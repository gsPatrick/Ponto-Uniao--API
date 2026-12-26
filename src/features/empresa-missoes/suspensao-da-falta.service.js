/** Quanto tempo cada falta suspende, e a conta refeita quando uma falta anterior deixa de existir. */
import { Op, QueryTypes } from "sequelize";
import { Missao, Participacao, Suspensao, sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { regrasDe } from "../regras/regras.service.js";
import { suspenderPor } from "../suspensao/suspender.service.js";

/** Faltas, falta desfeita e reservas que caem da mesma pessoa entram em fila. Sempre depois da trava da missão. */
export const travarFaltas = (contaId, transaction) => sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:chave))", { replacements: { chave: `falta:${contaId}` }, type: QueryTypes.SELECT, transaction });

/** A partir da última, todas suspendem o mesmo tanto. */
const horasPor = (dias, faltas) => dias[Math.min(faltas, dias.length) - 1] * 24;
/**
 * Se cada caso virasse falta agora: as faltas que a pessoa já tem na janela e quanto a nova suspenderia. É a conta de `horasDaFalta`, feita antes.
 * casos: [{ participacao, conta, funcao, versao }]. Uma consulta para todos. Map participacao → { faltasRecentes, suspensaoPrevista: { horas, dias } }.
 */
export async function preverSuspensoes(casos) {
  if (!casos.length) return new Map();
  const em = agora(), faltas = await sequelize.query(`SELECT p.id, p.conta_id AS conta, m.inicio_em AS inicio FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.conta_id IN (:contas) AND p.situacao = 'falta' AND coalesce(p.falta_em, m.fim_em) <= :em`, { replacements: { contas: [...new Set(casos.map((c) => c.conta))], em }, type: QueryTypes.SELECT });
  return new Map(casos.map(({ participacao, conta, funcao, versao }) => {
    const { FALTAS_JANELA_DIAS, SUSPENSAO_DIAS } = regrasDe(versao, funcao), desde = new Date(em.getTime() - FALTAS_JANELA_DIAS * 864e5);
    const n = faltas.filter((f) => f.conta === conta && f.id !== participacao && f.inicio > desde).length, horas = horasPor(SUSPENSAO_DIAS, n + 1);
    return [participacao, { faltasRecentes: n, suspensaoPrevista: { horas, dias: horas / 24 } }];
  }));
}

/** Conta esta falta e as marcadas antes dela na janela, em qualquer empresa. A regra é a da reserva: a que a pessoa aceitou. */
async function horasDaFalta(funcao, p, em, transaction) {
  const { FALTAS_JANELA_DIAS, SUSPENSAO_DIAS } = regrasDe(p.regraVersao, funcao);
  const [{ faltas }] = await sequelize.query(`SELECT count(*)::int AS faltas FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.conta_id = :conta AND p.situacao = 'falta' AND (p.id = :esta OR (m.inicio_em > :desde AND coalesce(p.falta_em, m.fim_em) <= :marcada))`,
  { replacements: { conta: p.contaId, desde: new Date(em.getTime() - FALTAS_JANELA_DIAS * 864e5), esta: p.id, marcada: p.faltaEm }, type: QueryTypes.SELECT, transaction });
  return horasPor(SUSPENSAO_DIAS, faltas);
}
/** A suspensão corre da hora da falta. */
export const suspenderFalta = async (missao, p, em, transaction) => suspenderPor(missao, p, { motivo: "falta", horas: await horasDaFalta(missao.funcao, p, em, transaction), inicioEm: em }, transaction);

/** A segunda falta vira a primeira quando a anterior é desfeita: a suspensão dela encurta. Nunca aumenta. Devolve quantas mudaram. */
export async function refazerSuspensoes(contaId, transaction) {
  const abertas = await Suspensao.findAll({ where: { contaId, motivo: "falta", encerradaEm: null, participacaoId: { [Op.ne]: null } }, lock: true, transaction });
  let mudaram = 0;
  for (const s of abertas) {
    const p = await Participacao.findByPk(s.participacaoId, { include: { model: Missao, as: "missao", attributes: ["funcao"] }, transaction });
    if (p.situacao !== "falta" || !p.faltaEm) continue;
    const fimEm = new Date(s.inicioEm.getTime() + await horasDaFalta(p.missao.funcao, p, s.inicioEm, transaction) * 36e5);
    if (fimEm >= s.fimEm) continue;
    await s.update({ fimEm, ate: diaEm(fimEm), ...(fimEm <= agora() && { encerradaEm: agora(), encerradaMotivo: "desfeita" }) }, { transaction });
    mudaram += 1;
  }
  return mudaram;
}
