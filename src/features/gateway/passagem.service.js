/**
 * Passa o saldo antigo das empresas para a parte automática. Antes, a equipe manda o dinheiro para a conta da Efí.
 * Só passa se ele já estiver lá, por cima de tudo o que a conta deve. O saldo de cada empresa não muda. Unidade devendo fica como está.
 */
import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { Auditoria, Cobranca, Unidade, sequelize } from "../../models/index.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { conflito, naoPermitido } from "../../utils/app-error.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emReais } from "../../utils/moeda.js";
import { agora, daqui } from "../../utils/relogio.js";
import { devolucaoAConferir } from "../pagamentos/devolucao.service.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { regrasAgora } from "../regras/regras-ler.service.js";
import { lancar } from "../saldo/saldo-lancar.service.js";
import { contaDoAutomatico, lerConferencia } from "./conferencia.service.js";
import { travarGateway } from "./falta-para-ativar.service.js";

const antigas = (transaction) => consulta("SELECT v.unidade_id AS unidade, u.empresa_id AS empresa, sum(v.centavos)::bigint AS centavos FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE v.modo = 'manual' GROUP BY 1, 2 HAVING sum(v.centavos) > 0 ORDER BY 1", {}, transaction);
const somar = (linhas) => linhas.reduce((t, l) => t + l.centavos, 0);
/** Recarga que já caiu na conta e ainda não entrou no saldo da empresa: também tem dono. */
async function recargasSemCredito() {
  let soma = 0;
  for (const c of await Cobranca.findAll({ where: { modo: "automatico", situacao: { [Op.ne]: "paga" }, codigo: { [Op.ne]: "" }, venceEm: { [Op.gt]: daqui({ dias: -7 }) } }, limit: 300 })) { const r = await provedorDe(c).consultarCobranca(c.idExterno); if (r.situacao === "paga") soma += r.centavos; }
  return soma;
}
/** O que está livre na conta: fora o que ela deve, a reserva, a comissão que ainda não saiu e as recargas sem crédito. */
async function livre() {
  const x = await lerConferencia();
  return { naConta: x.firme ? Math.max(0, x.sobra - x.comissao - x.comissaoEmVoo - await recargasSemCredito()) : 0, devido: x.devido };
}
export async function verPassagem() {
  const [linhas, { naConta }] = [await antigas(), await livre()], total = somar(linhas);
  return { total: reais(total), unidades: linhas.length, empresas: new Set(linhas.map((l) => l.empresa)).size, livreNaConta: reais(naConta), falta: reais(Math.max(0, total - naConta)), cobre: naConta >= total };
}
/** `total`: o que a tela mostrou. Mudou no meio, nada acontece. */
export async function passar(equipe, { senha, total }, ip) {
  await exigirSenha(equipe, senha);
  const { naConta, devido } = await livre(), id = randomUUID();
  const feito = await sequelize.transaction(async (transaction) => {
    await travarGateway(transaction);
    if ((await regrasAgora(transaction)).valores.MODO_FINANCEIRO !== "automatico") throw naoPermitido("modo-manual", "Ligue o modo automático antes de passar o saldo.");
    await Unidade.findAll({ where: { id: (await antigas(transaction)).map((l) => l.unidade) }, attributes: ["id"], order: ["id"], lock: true, transaction }); // quem está publicando agora termina antes
    if (await devolucaoAConferir(transaction)) throw conflito("pix-devolvido", "Há Pix devolvido para registrar. Registre antes de passar o saldo.");
    const linhas = await antigas(transaction), soma = somar(linhas);
    if (!soma) throw naoPermitido("sem-saldo", "Não há saldo antigo para passar.");
    if (soma !== paraCentavos(total)) throw conflito("valor-diferente", `O saldo antigo agora é ${emReais(soma)}. Confira e confirme de novo.`, { campo: "total", total: reais(soma) });
    if ((await contaDoAutomatico()).devido !== devido) throw conflito("mudou-agora", "Entrou ou saiu dinheiro da conta agora. Confira e confirme de novo.");
    if (naConta < soma) throw naoPermitido("falta-na-conta", `Mande antes o dinheiro para a conta da Efí. Faltam ${emReais(soma - naConta)}.`, { falta: reais(soma - naConta) });
    for (const { unidade: unidadeId, centavos } of linhas) {
      const linha = { unidadeId, tipo: "passagem", por: "Ponto União", texto: "Saldo passado de conta" };
      await lancar({ ...linha, centavos: -centavos, modo: "manual", chave: `passagem:${id}:${unidadeId}:sai` }, transaction);
      await lancar({ ...linha, centavos, modo: "automatico", chave: `passagem:${id}:${unidadeId}:entra` }, transaction);
    }
    await Auditoria.create({ contaId: equipe.id, acao: "gateway.passagem", alvo: id, detalhe: { centavos: soma, unidades: linhas.length }, ip, em: agora() }, { transaction });
    return { id, total: reais(soma), unidades: linhas.length };
  });
  return feito;
}
