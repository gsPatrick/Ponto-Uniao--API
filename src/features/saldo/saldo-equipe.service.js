/** O saldo que a equipe põe direto na conta da empresa, sem pedido dela, e a correção. O livro nunca muda: corrigir é outro lançamento. */
import { Op } from "sequelize";
import { Auditoria, Cobranca, Empresa, Movimento, Unidade, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emReais } from "../../utils/moeda.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { lancar, saldoDe } from "./saldo-lancar.service.js";

const QUEM = "Ponto União";
const naUnidade = (id, fn) => sequelize.transaction(async (transaction) => {
  const alvo = await Unidade.findOne({ where: { id, removidaEm: null }, attributes: ["empresaId"], transaction });
  const empresa = alvo && await Empresa.findByPk(alvo.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  if (!empresa || empresa.situacao === "encerrada") throw naoExiste("Não encontramos esta unidade.");
  await Unidade.findByPk(id, { lock: true, transaction });
  return fn(empresa, transaction);
});
const resposta = async (m, transaction) => ({ id: m.id, unidade: m.unidadeId, valor: reais(m.centavos), motivo: m.detalhe, em: m.em, saldo: reais(await saldoDe(m.unidadeId, transaction)) });
const avisarEmpresa = (empresa, unidadeId, modelo, chave, transaction) => avisar({ empresa: empresa.id, unidade: unidadeId, permissao: "dinheiro", modelo, chave }, transaction);
/** O mesmo pedido outra vez devolve o que já foi feito. Com outros dados, é engano: avisa em vez de calar. */
async function jaFeito(chave, centavos, unidadeId, transaction) {
  const m = await Movimento.findOne({ where: { chave }, transaction });
  if (m && (m.centavos !== centavos || (unidadeId && m.unidadeId !== unidadeId))) throw conflito("chave-repetida", "Este pedido já foi feito com outros dados. Atualize a página e confira o saldo antes de repetir.");
  return m;
}

/** `valor` em reais. `motivo` a empresa vê; `nota` fica só para a equipe. Entra na parte manual: este dinheiro está na conta da equipe, e não no gateway. */
export const adicionarSaldo = (equipe, { unidadeId, valor, motivo, nota = "" }, chaveDeRepeticao, ip) => naUnidade(unidadeId, async (empresa, transaction) => {
  const [chave, centavos] = [`equipe:${chaveDeRepeticao}`, paraCentavos(valor)];
  if (centavos <= 0) throw naoPermitido("valor", "Digite um valor maior que zero.", { campo: "valor" });
  const antes = await jaFeito(chave, centavos, unidadeId, transaction);
  if (antes) return resposta(antes, transaction);
  await lancar({ unidadeId, tipo: "recarga", centavos, por: QUEM, texto: "Saldo adicionado", detalhe: motivo, chave }, transaction);
  const m = await Movimento.findOne({ where: { chave }, transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "saldo.adicionar", alvo: m.id, detalhe: { empresa: empresa.id, unidade: unidadeId, centavos, motivo, nota }, ip, em: agora() }, { transaction });
  await avisarEmpresa(empresa, unidadeId, "saldo-adicionado", `saldo-equipe:${m.id}`, transaction);
  return resposta(m, transaction);
});

/**
 * Tira parte ou tudo de uma entrada de saldo lançada errado. Nunca mais do que ela trouxe.
 * Se a empresa já usou esse dinheiro, há missão que ficaria sem fundo: responde 409 com quanto falta, e só segue com `mesmoAssim`.
 */
export async function corrigirSaldo(equipe, movimentoId, { valor, motivo, nota = "", mesmoAssim = false }, chaveDeRepeticao, ip) {
  const alvo = await Movimento.findOne({ where: { id: movimentoId, tipo: "recarga" } });
  if (!alvo) throw naoExiste("Não encontramos esta entrada de saldo.");
  return naUnidade(alvo.unidadeId, async (empresa, transaction) => {
    const prefixo = `ajuste:${alvo.id}:`, chave = prefixo + chaveDeRepeticao;
    const tirado = -((await Movimento.sum("centavos", { where: { chave: { [Op.startsWith]: prefixo, [Op.ne]: chave } }, transaction })) ?? 0);
    const centavos = valor === undefined || valor === null ? alvo.centavos - tirado : paraCentavos(valor);
    const antes = await jaFeito(chave, -centavos, null, transaction);
    if (antes) return resposta(antes, transaction);
    if (centavos <= 0 || centavos > alvo.centavos - tirado) throw naoPermitido("valor", tirado >= alvo.centavos ? "Esta entrada já foi toda corrigida." : `Dá para corrigir até ${emReais(alvo.centavos - tirado)}.`, { campo: "valor" });
    const sobra = await saldoDe(alvo.unidadeId, transaction, alvo.modo) - centavos;
    if (sobra < 0 && !mesmoAssim) throw conflito("sem-fundo", `A empresa já usou parte deste saldo em missões. A unidade ficaria devendo ${emReais(-sobra)}.`, { falta: reais(-sobra) });
    await lancar({ unidadeId: alvo.unidadeId, tipo: "ajuste", centavos: -centavos, por: QUEM, texto: "Correção de saldo", detalhe: motivo, chave, podeFaltar: true, modo: alvo.modo }, transaction);
    const m = await Movimento.findOne({ where: { chave }, transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "saldo.corrigir", alvo: m.id, detalhe: { empresa: empresa.id, unidade: alvo.unidadeId, de: alvo.id, centavos, motivo, nota, ...(sobra < 0 && { devendo: -sobra }) }, ip, em: agora() }, { transaction });
    // Tudo tirado: a recarga foi confirmada por engano, e o Pix dela pode ser o de outra. O código volta a valer.
    if (tirado + centavos === alvo.centavos && alvo.chave?.startsWith("recarga:")) await Cobranca.update({ codigoPix: null }, { where: { id: alvo.chave.slice(8) }, transaction });
    await avisarEmpresa(empresa, alvo.unidadeId, "saldo-corrigido", `saldo-equipe:${m.id}`, transaction);
    return resposta(m, transaction);
  });
}
