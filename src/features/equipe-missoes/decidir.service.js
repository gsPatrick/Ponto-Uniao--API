/** A decisão da equipe: muda a situação, guarda o motivo e avisa os dois lados. */
import { Auditoria, Participacao, Suspensao } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { combinado } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { registrarFalta } from "../empresa-missoes/falta.service.js";
import { minutosInformados } from "../empresa-missoes/horas.service.js";
import { acertarNegada } from "../empresa-missoes/presenca.service.js";
import { refazerSuspensoes, travarFaltas } from "../empresa-missoes/suspensao-da-falta.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { comMissao, fechar, mudar } from "../participacao/participacao.service.js";

const EQUIPE = "Ponto União";
const JA = () => naoPermitido("ja-decidido", "Este caso não está esperando decisão.");

/** Trava a missão, confere que o caso ainda espera e registra quem decidiu. */
async function decidir(equipe, participacaoId, acao, { decisao, motivo }, ip, fn) {
  const alvo = await Participacao.findByPk(participacaoId, { attributes: ["missaoId"] });
  if (!alvo) throw naoExiste("Não encontramos este caso.");
  return comMissao(alvo.missaoId, async (missao, transaction) => {
    const p = missao.participacoes.find((x) => x.id === participacaoId);
    if (missao.canceladaEm) throw JA();
    const detalhe = await fn(missao, p, transaction);
    await Auditoria.create({ contaId: equipe.id, acao, alvo: participacaoId, detalhe: { decisao, motivo, ...detalhe }, ip }, { transaction });
    return { id: participacaoId, status: p.situacao, decisao };
  });
}
/** Um aviso para cada lado, com o mesmo motivo. */
async function contar(missao, p, chave, { pessoa, loja, motivo, tipo = "evento" }, transaction) {
  const comum = { missao: missao.id, texto: resumoMissao(missao, motivo) };
  await avisar({ ...comum, conta: p.contaId, tipo, titulo: pessoa, chave: `equipe:${chave}:pessoa` }, transaction);
  await avisar({ ...comum, empresa: missao.empresaId, unidade: missao.unidadeId, permissao: "horas", tipo: "evento", titulo: loja, chave: `equipe:${chave}:loja` }, transaction);
}
const nome = (p) => p.autonomo?.nome.split(" ")[0] || "a pessoa";

export const decidirHoras = (equipe, id, d, ip) => decidir(equipe, id, `horas.${d.decisao}`, d, ip, async (missao, p, transaction) => {
  if (p.situacao !== "analise" || p.acerto?.stage !== "revisao") throw JA();
  const horasDe = { pessoa: () => p.acerto.hours, loja: () => p.acerto.offer?.hours ?? p.acerto.hours };
  const minutos = d.decisao === "outro" ? minutosInformados(missao, p, d.from, d.to).minutos : Math.min(Math.round(horasDe[d.decisao]() * 60), combinado(missao, p));
  await fechar(missao, p, minutos, { por: equipe.id, porNome: EQUIPE, acao: "horas.equipe", campos: { acerto: { ...p.acerto, decisao: { resultado: d.decisao, motivo: d.motivo, hours: minutos / 60, ...(d.decisao === "outro" && { from: d.from, to: d.to }) } } } }, transaction);
  await contar(missao, p, `horas:${p.id}`, { tipo: "horas", pessoa: "Seus horários foram revisados", loja: `Os horários de ${nome(p)} foram revisados`, motivo: d.motivo }, transaction);
  return { minutos, centavos: p.valorCentavos };
});
export const decidirNegada = (equipe, id, d, ip) => decidir(equipe, id, `negada.${d.decisao}`, d, ip, async (missao, p, transaction) => {
  if (p.situacao !== "barrada" || p.negada?.stage !== "revisao") throw JA();
  const quem = { por: equipe.id, porNome: EQUIPE, acao: "negada.equipe" };
  const negada = { decisao: { resultado: d.decisao, motivo: d.motivo } };
  if (d.decisao === "certa") {
    const h = await acertarNegada(missao, p, { ...quem, negada }, transaction);
    return void await contar(missao, p, h.id, { pessoa: "O caso foi revisado. Não conta como falta", loja: "A entrada negada foi revisada", motivo: d.motivo }, transaction);
  }
  await p.update({ negada: { ...p.negada, ...negada } }, { transaction });
  // Se a loja desfizer depois, a pessoa volta a "confirmada", e não ao caso já decidido.
  await registrarFalta(missao, p, { ...quem, antes: "confirmada" }, transaction);
  await contar(missao, p, `falta:${p.id}`, { pessoa: "A entrada negada foi revisada", loja: `A falta de ${nome(p)} foi registrada`, motivo: d.motivo }, transaction);
});
/** Aceita: a falta e a suspensão somem, e a da falta seguinte encurta. Negada: a suspensão continua, e a pessoa pode explicar de novo. */
export async function decidirJustificativa(equipe, id, d, ip) {
  const alvo = await Suspensao.findByPk(id, { attributes: ["participacaoId"] });
  if (!alvo?.participacaoId) throw naoExiste("Não encontramos este caso.");
  const r = await decidir(equipe, alvo.participacaoId, `suspensao.${d.decisao}`, d, ip, async (missao, p, transaction) => {
    await travarFaltas(p.contaId, transaction);
    const s = await Suspensao.findByPk(id, { lock: true, transaction });
    if (s.encerradaEm || !s.justificativa) throw JA();
    const { justificativa } = s;
    if (d.decisao === "negar") {
      await s.update({ justificativa: null, recusada: { ...justificativa, motivo: d.motivo, em: diaEm(agora()) } }, { transaction });
      await avisar({ conta: p.contaId, tipo: "evento", titulo: "Sua justificativa não foi aceita", texto: resumoMissao(missao, d.motivo), missao: missao.id }, transaction);
      await avisar({ empresa: missao.empresaId, unidade: missao.unidadeId, permissao: "horas", tipo: "evento", titulo: `A falta de ${nome(p)} foi mantida`, texto: resumoMissao(missao, d.motivo), missao: missao.id }, transaction);
      return { suspensao: id, justificativa };
    }
    // O lugar da falta já voltou para o saldo. Se a pessoa saísse antes da sobra ser contada, ele voltaria duas vezes.
    if (missao.pagaAntes && !missao.sobraEm) throw naoPermitido("missao-aberta", "Espere a missão terminar para aceitar a justificativa.");
    await s.update({ encerradaEm: agora(), encerradaMotivo: "justificada" }, { transaction });
    // "saiu" contaria como cancelamento da pessoa na reputação. "perdeu" não conta como nada.
    const h = p.situacao === "falta" && await mudar(p, { situacao: "perdeu", antes: "falta" }, { por: equipe.id, acao: "falta.justificada", detalhe: { motivo: d.motivo } }, transaction);
    const encurtadas = await refazerSuspensoes(p.contaId, transaction);
    await contar(missao, p, h ? h.id : `suspensao:${id}`, { pessoa: "Sua justificativa foi aceita", loja: `A falta de ${nome(p)} foi justificada`, motivo: d.motivo }, transaction);
    return { suspensao: id, justificativa, encurtadas };
  });
  return { ...r, id };
}
