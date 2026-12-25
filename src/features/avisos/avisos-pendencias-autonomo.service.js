/** O que o sino do autônomo mostra a partir das missões e do dinheiro. Igual a notices(), em lib/worker.js do front. */
import { naJanelaSql, semChoqueSql } from "../missoes/janela.service.js";
import { contaEmVerificacao } from "../alertas/alertas.service.js";
import { semAnaliseSql } from "../missoes/em-analise.service.js";
import { Op, QueryTypes } from "sequelize";
import { Autonomo, CursoFeito, Missao, Participacao, sequelize } from "../../models/index.js";
import { diaMes, proximoRepasse } from "../../utils/calendario.js";
import { centavosDe, minutosTrabalhados } from "../../utils/horas.js";
import { agora, daqui } from "../../utils/relogio.js";
import { emReais } from "../../utils/moeda.js";
import { diaEm } from "../../utils/tempo.js";
import { horario, quando } from "../participacao/missao-textos.service.js";
import { funcao } from "../../config/funcoes.js";
import { regrasAgora, regrasDe } from "../regras/regras.service.js";
import { buscarVagas } from "../missoes/vagas-busca.service.js";
import { SINO_DIAS } from "./avisos.constants.js";

const onde = (m) => `${funcao(m.funcao).nome}, ${quando(m)}, ${horario(m)}`;
const missaoDe = (v) => ({ id: v.id, funcao: v.funcao, dia: v.dia, inicioMin: v.inicio_min, duracaoMin: v.duracao_min, fuso: v.fuso });

/** Problema da missão; sem `stage`, falta a pessoa informar os horários. */
function problemaDe(m, p) {
  if (m.canceladaEm) return null;
  if (p.situacao === "analise") return p.acerto;
  const fim = m.fimEm.getTime() + ((p.extraEstado === "aceita" ? p.extraMin : 0) + regrasDe(m.regraVersao).SAIDA_ATE_MIN) * 6e4;
  if (agora() < fim) return null;
  if (p.situacao === "presente") return { kind: p.manual ? "entrada" : "saida" };
  return ["reservada", "confirmada"].includes(p.situacao) ? { kind: "entrada" } : null;
}
function daMissao(m, p, prefs) {
  const aviso = (id, kind, title, extra = "") => ({ id, kind, title, text: `${onde(m)}${extra}`, mission: m.id });
  const problema = problemaDe(m, p);
  if (problema && (!problema.stage || problema.stage === "outro")) return aviso(`problema-${m.id}-${problema.stage || "novo"}`, "responder", problema.stage ? "A loja informou outro horário" : problema.kind === "saida" ? "Faltou o check-out" : "Faltou o check-in");
  if (problema) return aviso(`analise-${m.id}-${problema.stage}`, "analise", "Horários em análise");
  if (m.canceladaEm) return aviso(`cancelada-${m.id}`, "cancelada", "A loja cancelou a missão");
  if (prefs.lembrete && p.situacao === "reservada" && m.inicioEm - agora() <= regrasDe(p.regraVersao).CONFIRMA_DE_H * 36e5) return aviso(`presenca-${m.id}`, "presenca", "Confirme sua presença");
  if (!prefs.pagamentos || p.situacao !== "finalizada") return null;
  const valor = p.valorCentavos ?? centavosDe(minutosTrabalhados(m, p), m.valorHoraCentavos);
  return aviso(`horas-${m.id}-${!!p.horasOkEm}`, "horas", p.horasOkEm ? "A loja confirmou suas horas" : "A loja está conferindo suas horas", `. ${emReais(valor)}`);
}
/** Missões com "avise-me" que abriram um lugar. */
const abriram = (contaId) => sequelize.query(`SELECT m.id, m.funcao, m.dia, m.inicio_min, m.duracao_min, m.fuso, g.gente FROM listas_pessoa l JOIN missoes m ON m.id = l.missao_id
    CROSS JOIN LATERAL (SELECT count(*)::int AS gente, coalesce(bool_or(p.conta_id = l.conta_id), false) AS esta FROM participacoes p WHERE p.missao_id = m.id AND p.situacao NOT IN ('saiu','perdeu')) g
  WHERE l.conta_id = :contaId AND l.tipo = 'avise' AND m.cancelada_em IS NULL AND m.inicio_em > :agora AND g.gente < m.vagas AND NOT g.esta AND ${naJanelaSql(":agora")} AND ${semChoqueSql("l.conta_id")}
    AND NOT EXISTS (SELECT 1 FROM relacoes r WHERE r.conta_id = l.conta_id AND r.empresa_id = m.empresa_id AND r.tipo IN ('bloqueado','escondida')) AND ${semAnaliseSql("l.conta_id")}`, { replacements: { contaId, agora: agora() }, type: QueryTypes.SELECT });

async function dinheiro(contaId) {
  const [d] = await sequelize.query(`SELECT n.pronto, n.previsto, u.dia, u.centavos
    FROM (SELECT 1) x LEFT JOIN LATERAL (SELECT g.repasse_previsto::text AS previsto, sum(g.centavos)::bigint AS pronto FROM ganhos g WHERE g.conta_id = :contaId AND g.repasse_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM retencoes r WHERE r.ganho_id = g.id AND r.situacao <> 'liberado') GROUP BY g.repasse_previsto ORDER BY g.repasse_previsto LIMIT 1) n ON true LEFT JOIN LATERAL (SELECT dia, centavos FROM repasses WHERE conta_id = :contaId AND tipo = 'semanal' AND situacao = 'pago' ORDER BY dia DESC LIMIT 1) u ON true`, { replacements: { contaId }, type: QueryTypes.SELECT });
  if (!d.pronto && !d.dia) return [];
  // A data é a gravada no ganho. Se já passou, o Pix está atrasado e sai no próximo dia de repasse.
  const hoje = diaEm(agora()), proximo = d.previsto >= hoje ? d.previsto : proximoRepasse(hoje);
  return [
    { id: `proximo-${proximo}`, kind: "proximo", title: `Próximo Pix em ${diaMes(proximo)}`, text: `${emReais(d.pronto ?? 0)} com as horas já confirmadas.` },
    ...(d.dia ? [{ id: `pago-${d.dia}`, kind: "pix", title: "Pix enviado", text: `${emReais(d.centavos)} em ${diaMes(d.dia)}.` }] : []),
  ];
}
/** A primeira da lista dela. Sem saber onde a pessoa ou a loja está, não dá para dizer "perto". */
async function perto(contaId, prefs) {
  const pessoa = await Autonomo.findByPk(contaId, { attributes: ["latitude", "longitude"] });
  if (pessoa?.latitude == null || await contaEmVerificacao(contaId)) return [];
  const cursos = prefs.liberadas ? (await CursoFeito.findAll({ where: { contaId }, raw: true })).map((c) => c.curso) : [];
  const { linhas: [vaga] } = await buscarVagas({ contaId, posicao: pessoa, cursos }, { ...prefs, distancia: prefs.distancia ?? "todas", estado: "abertas", ordem: "perto" }, { limite: 1, contar: false });
  if (vaga?.km == null || vaga.km > (await regrasAgora()).valores.PERTO_KM) return [];
  const v = await Missao.findByPk(vaga.id);
  return [{ id: `vaga-${v.id}`, kind: "perto", title: "Missão perto de você", text: `${funcao(v.funcao).nome}, ${quando(v)}. ${emReais(centavosDe(v.duracaoMin, v.valorHoraCentavos))}`, mission: v.id }];
}
export async function pendenciasAutonomo(conta, prefs) {
  const [minhas, abertas, pix, vaga] = await Promise.all([
    Participacao.findAll({
      where: { contaId: conta.id, situacao: { [Op.notIn]: ["saiu", "perdeu", "falta", "barrada"] }, [Op.or]: [{ "$missao.fim_em$": { [Op.gt]: daqui({ dias: -SINO_DIAS }) } }, { situacao: { [Op.ne]: "finalizada" } }] },
      include: { model: Missao, as: "missao", required: true },
      order: [[{ model: Missao, as: "missao" }, "inicioEm", "ASC"]],
    }),
    abriram(conta.id), prefs.pagamentos ? dinheiro(conta.id) : [], prefs.perto ? perto(conta.id, prefs) : [],
  ]);
  return [
    ...abertas.map((m) => ({ id: `abriu-${m.id}-${m.gente}`, kind: "abriu", title: "Abriu um lugar", text: onde(missaoDe(m)), mission: m.id })),
    ...minhas.map((p) => daMissao(p.missao, p, prefs)).filter(Boolean), ...vaga, ...pix,
  ];
}
