/** Turmas de curso presencial, como a pessoa vê: lugares, a inscrição dela e até quando dá para cancelar. */
import { Op, QueryTypes } from "sequelize";
import { regrasDe } from "../../config/regras-versoes.js";
import { sequelize, Turma, TurmaInscricao } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm, horaTexto, momentoEm } from "../../utils/tempo.js";
import { OCUPAM_LUGAR, PASSADAS_NA_TELA } from "./turmas.constants.js";

export const horarioDaTurma = (t) => `${horaTexto(t.inicioMin)} às ${horaTexto(t.inicioMin + t.duracaoMin)}`;
export const quandoDaTurma = (t) => (t.dia ? `${diaCurto(t.dia, diaEm(agora()))}, ${horarioDaTurma(t)}` : t.quandoTexto);
/** Até quando dá para cancelar, pela regra do dia da inscrição. A turma mudou de dia depois dela: até o começo. */
export function cancelaAte(t, i) {
  const mudou = t.mudouEm && t.mudouEm > i.inscritaEm;
  return new Date(t.inicioEm.getTime() - (mudou ? 0 : regrasDe(i.regraVersao).TURMA_CANCELA_ATE_H * 36e5));
}
/** Map de turma para quantos lugares estão ocupados. */
export async function inscritosEm(ids, transaction) {
  const linhas = ids.length ? await sequelize.query("SELECT turma_id AS id, count(*)::int AS n FROM turma_inscricoes WHERE turma_id IN (:ids) AND situacao IN (:ocupam) GROUP BY turma_id", { replacements: { ids, ocupam: OCUPAM_LUGAR }, type: QueryTypes.SELECT, transaction }) : [];
  return new Map(linhas.map((l) => [l.id, l.n]));
}
export const verTurma = (t, n = 0, i = null) => ({
  id: t.id, name: t.nome, text: t.texto, curso: t.curso, place: t.lugar, how: t.como, when: quandoDaTurma(t),
  date: t.dia ?? "", start: t.dia ? t.inicioMin / 60 : null, hours: t.dia ? t.duracaoMin / 60 : null, seats: t.lugares, left: Math.max(0, t.lugares - n), canceled: !!t.canceladaEm, reason: t.canceladaMotivo,
  started: !!t.inicioEm && t.inicioEm <= agora(), over: !!t.fimEm && t.fimEm <= agora(), changedAt: t.mudouEm ?? "",
  mine: i && OCUPAM_LUGAR.includes(i.situacao) ? { stage: i.situacao, on: diaEm(i.inscritaEm), at: i.inscritaEm, ruleVersion: i.regraVersao, until: momentoEm(cancelaAte(t, i)) } : null,
});
/** O formato antigo, só com texto. */
export const comoTexto = ({ id, name, text, place, when, how }) => ({ id, name, text, place, when, how });
/** As que vêm e as sem data; e as da própria pessoa, também canceladas e passadas. */
export async function turmasPara(conta) {
  const minhas = conta.tipo === "autonomo" ? await TurmaInscricao.findAll({ where: { contaId: conta.id, situacao: OCUPAM_LUGAR } }) : [];
  const abertas = { canceladaEm: null, [Op.or]: [{ fimEm: null }, { fimEm: { [Op.gt]: agora() } }] };
  const passadas = { id: minhas.map((i) => i.turmaId), [Op.or]: [{ canceladaEm: { [Op.ne]: null } }, { fimEm: { [Op.lte]: agora() } }] };
  const lista = (await Promise.all([
    Turma.findAll({ where: abertas, order: [["inicioEm", "ASC NULLS LAST"], ["nome", "ASC"], ["id", "ASC"]] }),
    minhas.length ? Turma.findAll({ where: passadas, order: [["inicioEm", "DESC"], ["id", "ASC"]], limit: PASSADAS_NA_TELA }) : [],
  ])).flat();
  const quantos = await inscritosEm(lista.map((t) => t.id));
  return lista.map((t) => verTurma(t, quantos.get(t.id), minhas.find((i) => i.turmaId === t.id)));
}
/**
 * A turma da pessoa que bate com este horário, ou null: { id, name, date, start, hours, text }. `menos`: não olhar esta.
 * A reserva de missão chama isto com a linha do autônomo já travada, que é a mesma fila da inscrição.
 */
export async function turmaNoHorario(contaId, { inicioEm, fimEm }, transaction, menos = null) {
  const lista = await TurmaInscricao.findAll({ where: { contaId, situacao: OCUPAM_LUGAR, ...(menos && { turmaId: { [Op.ne]: menos } }) }, include: { model: Turma, as: "turma", required: true, where: { canceladaEm: null, inicioEm: { [Op.lt]: fimEm }, fimEm: { [Op.gt]: inicioEm } } }, transaction });
  const [t] = lista.map((i) => i.turma).sort((a, b) => a.inicioEm - b.inicioEm);
  return t ? { id: t.id, name: t.nome, date: t.dia, start: t.inicioMin / 60, hours: t.duracaoMin / 60, text: `${t.nome}, ${horarioDaTurma(t)}` } : null;
}
/** Todas as inscrições, também as canceladas, para a cópia dos dados. */
export async function minhasTurmas(contaId) {
  const lista = await TurmaInscricao.findAll({ where: { contaId }, include: { model: Turma, as: "turma" }, order: [["inscritaEm", "DESC"]] });
  return lista.map(({ turma: t, situacao, inscritaEm, saida }) => ({ turma: t.nome, lugar: t.lugar, quando: t.inicioEm ? momentoEm(t.inicioEm) : t.quandoTexto, curso: t.curso, situacao, inscritaEm: diaEm(inscritaEm), saida, turmaCancelada: !!t.canceladaEm }));
}
