import { randomUUID } from "node:crypto";
import { Auditoria, Empresa, Missao, sequelize } from "../../models/index.js";
import { conflito, naoPermitido, proibido } from "../../utils/app-error.js";
import { cifrarTexto, seisNumeros } from "../../utils/cripto.js";
import { reais } from "../../utils/horas.js";
import { exigirEmpresaVerificada } from "../alertas/alertas.service.js";
import { exigirProcuracao } from "../documentos/procuracao.service.js";
import { textoBloqueio } from "../faturas/bloqueio-texto.service.js";
import { pagaAntes } from "../../utils/modo.js";
import { mudou } from "../avisos/avisar.service.js";
import { carregarRegras, regrasAgora, regrasDe } from "../regras/regras.service.js";
import { lancar } from "../saldo/saldo-lancar.service.js";
import { conferirCursos } from "./cursos-pedidos.service.js";
import { acharUnidade, erroDosDias, montar } from "./montar.service.js";

/**
 * A regra mudou depois que a tela abriu: ninguém paga um valor nem ganha um prazo que não viu. Só para quando muda dinheiro ou o dia em que a missão abre.
 * Meio centavo por pessoa pode arredondar diferente no aparelho: isso não é preço novo.
 */
async function conferirRegra(dados, pronta, { versao, valores }, transaction) {
  const outroValor = dados.total !== undefined && Math.abs(Math.round(dados.total * 100) - pronta.total) > dados.seats * pronta.dias.length;
  const vista = dados.ruleVersion;
  if (vista && vista < versao) await carregarRegras([vista], transaction);
  const outraRegra = vista !== undefined && vista < versao;
  const outroPrazo = outraRegra && regrasDe(vista).RESERVA_DIAS !== valores.RESERVA_DIAS;
  if (!outroValor && !outroPrazo) return;
  const novos = { ruleVersion: versao, people: reais(pronta.pessoas), taxa: pronta.taxaPct, fee: reais(pronta.taxa), total: reais(pronta.total), rate: reais(pronta.valorHoraCentavos), bookAhead: valores.RESERVA_DIAS };
  if (outraRegra) throw conflito("regra-mudou", outroValor ? "O valor mudou. Confira o novo total e publique de novo." : "O dia em que a missão abre para as pessoas mudou. Confira e publique de novo.", { ...(outroValor && { campo: "total" }), ...novos });
  throw conflito("valor-diferente", "O valor mudou. Confira o novo total e publique de novo.", { campo: "total", ...novos });
}
/** Tudo ou nada: ou todos os dias vão ao ar, com o saldo já descontado, ou nenhum. */
export async function publicarMissoes(gestor, empresa, dados, ip) {
  await conferirCursos(dados.needs?.trainings);
  return sequelize.transaction(async (transaction) => {
    // Empresa, depois unidade: a ordem de todos (documentacao/Travas.md). SHARE espera quem bloqueia, desativa ou encerra, e deixa outra loja publicar junto.
    const viva = await Empresa.findByPk(empresa.id, { lock: transaction.LOCK.SHARE, transaction });
    if (viva.situacao === "bloqueada") throw proibido((await textoBloqueio(viva, transaction)).texto, "empresa-bloqueada");
    if (viva.situacao === "desativada") throw proibido("A conta da empresa está desativada.", "conta-desativada");
    if (viva.encerramentoPedidoEm || viva.situacao === "encerrada") throw proibido("A empresa está sendo encerrada. Para voltar a publicar, desista do encerramento em Conta.", "empresa-encerrando");
    // A trava vem antes de inserir: o contrário prenderia duas publicações uma na outra.
    const unidade = await acharUnidade(gestor, dados.unit, { lock: true, transaction });
    await exigirEmpresaVerificada(empresa.id, transaction);
    await exigirProcuracao(gestor, transaction);
    const regra = await regrasAgora(transaction);
    const pronta = montar(dados, unidade, regra.valores);
    const erro = erroDosDias(pronta, unidade);
    if (erro) throw naoPermitido("horario", erro, { campo: "days" });
    await conferirRegra(dados, pronta, regra, transaction);

    const [lote, comSaldo] = [randomUUID(), pagaAntes(viva, regra.valores)];
    const missoes = await Missao.bulkCreate(pronta.dias.map(({ dia, inicioEm, fimEm }) => ({
      empresaId: empresa.id, unidadeId: unidade.id, funcao: dados.roleId, dia, inicioEm, fimEm, inicioMin: pronta.inicioMin, duracaoMin: pronta.duracaoMin, fuso: unidade.fuso,
      vagas: dados.seats, valorHoraCentavos: pronta.valorHoraCentavos, taxaPct: pronta.taxaPct, adicional: dados.bonus, notas: dados.notes, endereco: unidade.endereco, latitude: unidade.latitude, longitude: unidade.longitude,
      exige: pronta.needs, oferece: dados.perks, codigoCifrado: cifrarTexto(seisNumeros()), lote, publicadaPor: gestor.id, publicadaPorNome: gestor.nome, pagaAntes: comSaldo, regraVersao: regra.versao,
    })), { transaction });
    if (comSaldo) await lancar({ unidadeId: unidade.id, tipo: "missao", centavos: -pronta.total, por: gestor.nome, texto: `${missoes.length} ${missoes.length === 1 ? "missão publicada" : "missões publicadas"}`, chave: `publicar:${lote}` }, transaction);
    await Auditoria.create({ contaId: gestor.contaId, acao: "missao.publicar", alvo: lote, detalhe: { regra: regra.versao, missoes: missoes.length, centavos: pronta.total, taxa: pronta.taxa, pagaAntes: comSaldo }, ip }, { transaction });
    await mudou({ empresa: empresa.id, unidade: unidade.id, lote }, transaction);
    return { ids: missoes.map((m) => m.id), batch: lote };
  });
}
