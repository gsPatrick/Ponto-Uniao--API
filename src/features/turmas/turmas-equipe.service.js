/** O lado da equipe: criar, editar e cancelar turmas. As rotas ficam com o painel. Toda mudança fica na auditoria, com o antes e o depois. */
import { Op } from "sequelize";
import { Auditoria, Autonomo, sequelize, Turma, TurmaInscricao } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { instante } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { OCUPAM_LUGAR } from "./turmas.constants.js";
import { inscritosEm, quandoDaTurma, verTurma as ver } from "./turmas.service.js";

const FILTRO = {
  proximas: () => ({ canceladaEm: null, [Op.or]: [{ fimEm: null }, { fimEm: { [Op.gt]: agora() } }] }),
  passadas: () => ({ canceladaEm: null, fimEm: { [Op.lte]: agora() } }), canceladas: () => ({ canceladaEm: { [Op.ne]: null } }),
};
const daEquipe = (t, n = 0) => { const { mine, ...resto } = ver(t, n); return { ...resto, taken: n }; };
export async function listarTurmas({ situacao = "proximas", limite = 20, cursor = 0 }) {
  const { rows, count } = await Turma.findAndCountAll({ where: FILTRO[situacao](), order: [["inicioEm", situacao === "proximas" ? "ASC NULLS FIRST" : "DESC NULLS LAST"], ["nome", "ASC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const n = await inscritosEm(rows.map((t) => t.id));
  return emPartes(rows.map((t) => daEquipe(t, n.get(t.id))), count, { limite, cursor });
}
/** Com quem se inscreveu, por nome. */
export async function verTurma(id) {
  const t = await Turma.findByPk(id);
  if (!t) throw naoExiste("Não encontramos esta turma.");
  const lista = await TurmaInscricao.findAll({ where: { turmaId: id, situacao: OCUPAM_LUGAR } });
  const nomes = new Map((await Autonomo.findAll({ where: { contaId: lista.map((i) => i.contaId) }, attributes: ["contaId", "nome"] })).map((a) => [a.contaId, a.nome]));
  const people = lista.map((i) => ({ conta: i.contaId, name: nomes.get(i.contaId) ?? "", stage: i.situacao, em: i.inscritaEm, marcadaEm: i.marcadaEm })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return { ...daEquipe(t, lista.length), people };
}
async function campos({ name, text = "", curso = "", place, how = "", date, start, hours, seats }) {
  if (curso && !(await conteudoAtual()).cursos.some((c) => c.id === curso)) throw invalido("curso", "Escolha um curso da lista.", { campo: "curso" });
  const quando = date ? { dia: date, inicioMin: Math.round(start * 60), duracaoMin: Math.round(hours * 60) } : {};
  if (date) Object.assign(quando, { inicioEm: instante(date, quando.inicioMin), fimEm: instante(date, quando.inicioMin + quando.duracaoMin) });
  return { nome: name, texto: text, curso, lugar: place, como: how, ...quando, ...(seats && { lugares: seats }) };
}
const DATA = () => invalido("data", "Escolha um dia e um horário que ainda não passaram.", { campo: "date" });
const registrar = (equipe, acao, t, detalhe, ip, transaction) => Auditoria.create({ contaId: equipe.id, acao: `turma.${acao}`, alvo: t.id, detalhe, ip, em: agora() }, { transaction });
const GUARDA = ["nome", "texto", "curso", "lugar", "como", "dia", "inicioMin", "duracaoMin", "lugares"];

/** Sem `seats`, começa com os lugares da regra de agora. */
export async function criarTurma(equipe, dados, ip) {
  const c = await campos(dados);
  if (!c.dia || c.inicioEm <= agora()) throw DATA();
  const t = await sequelize.transaction(async (transaction) => {
    const { versao, valores } = await regrasAgora(transaction);
    const nova = await Turma.create({ lugares: valores.TURMA_LUGARES, ...c, regraVersao: versao, criadaPor: equipe.id }, { transaction });
    await registrar(equipe, "criar", nova, { nome: nova.nome, lugares: nova.lugares, regraVersao: versao }, ip, transaction);
    return nova;
  });
  return verTurma(t.id);
}
async function abrir(id, transaction) {
  const t = await Turma.findByPk(id, { lock: true, transaction });
  if (!t) throw naoExiste("Não encontramos esta turma.");
  if (t.canceladaEm) throw naoPermitido("turma-cancelada", "Esta turma foi cancelada.");
  if (t.fimEm && t.fimEm <= agora()) throw naoPermitido("turma-passou", "Esta turma já terminou.");
  return t;
}
async function avisarInscritos(t, chave, aviso, transaction) {
  const lista = await TurmaInscricao.findAll({ where: { turmaId: t.id, situacao: "inscrita" }, attributes: ["contaId"], order: [["contaId", "ASC"]], raw: true, transaction });
  for (const { contaId } of lista) await avisar({ conta: contaId, tipo: "evento", chave: `${chave}:${contaId}`, ...aviso }, transaction);
}
/** Menos lugares do que inscritos não tira ninguém: só fecha novas inscrições. Dia, horário ou lugar trocado avisa quem se inscreveu. */
export async function editarTurma(equipe, id, dados, ip) {
  const c = await campos(dados);
  await sequelize.transaction(async (transaction) => {
    const t = await abrir(id, transaction), antes = Object.fromEntries(GUARDA.map((k) => [k, t[k]]));
    if (!c.dia && t.dia) throw DATA();
    const outraHora = !!c.dia && (+c.inicioEm !== +t.inicioEm || c.duracaoMin !== t.duracaoMin), outroLugar = c.lugar !== t.lugar;
    if (outraHora && ((t.inicioEm && t.inicioEm <= agora()) || c.inicioEm <= agora())) throw DATA();
    await t.update({ ...c, ...(outraHora && { quandoTexto: "", mudouEm: agora() }) }, { transaction });
    const mudancas = Object.fromEntries(GUARDA.filter((k) => antes[k] !== t[k]).map((k) => [k, [antes[k], t[k]]]));
    if (!Object.keys(mudancas).length) return;
    await registrar(equipe, "editar", t, { mudancas }, ip, transaction);
    if (outraHora || outroLugar) await avisarInscritos(t, `turma-mudou:${id}:${+agora()}`, { titulo: outraHora ? "Sua turma mudou de horário" : "Sua turma mudou de lugar", texto: `${t.nome}: ${quandoDaTurma(t)}, em ${t.lugar}. Se não puder ir, cancele a inscrição.` }, transaction);
  });
  return verTurma(id);
}
export async function cancelarTurma(equipe, id, { motivo }, ip) {
  await sequelize.transaction(async (transaction) => {
    const t = await abrir(id, transaction);
    if (await TurmaInscricao.count({ where: { turmaId: id, situacao: "concluiu" }, transaction })) throw naoPermitido("turma-concluida", "Alguém já concluiu esta turma. Desmarque antes de cancelar.");
    await t.update({ canceladaEm: agora(), canceladaMotivo: motivo }, { transaction });
    await registrar(equipe, "cancelar", t, { nome: t.nome, motivo }, ip, transaction);
    await avisarInscritos(t, `turma-cancelada:${id}`, { titulo: "Sua turma foi cancelada", texto: `${t.nome}, ${quandoDaTurma(t)}. ${motivo}` }, transaction);
  });
  return verTurma(id);
}
