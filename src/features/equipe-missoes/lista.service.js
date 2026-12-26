/** Todas as missões, de todas as empresas, e uma por dentro. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Auditoria, Missao, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { regraSql } from "../../utils/regra-sql.js";
import { DENTRO, FEITA, GANHO } from "../../utils/valor-sql.js";
import { paraEmpresa } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";

const QUANDO = {
  proximas: "m.cancelada_em IS NULL AND m.inicio_em > :agora", acontecendo: "m.cancelada_em IS NULL AND m.inicio_em <= :agora AND m.fim_em > :agora",
  encerradas: "m.cancelada_em IS NULL AND m.fim_em <= :agora", canceladas: "m.cancelada_em IS NOT NULL", todas: "true",
};
const situacaoDe = (l) => (l.cancelada_em ? "cancelada" : l.inicio_em > agora() ? "proxima" : l.fim_em > agora() ? "acontecendo" : "encerrada");
/** Quem ainda devia ter chegado: a hora passou da tolerância da missão, pela regra em que ela nasceu. Em /painel só conta a missão que ainda não terminou. */
const ATRASADA = `p.entrada_em IS NULL AND p.situacao IN ('reservada','confirmada') AND m.cancelada_em IS NULL AND m.inicio_em + ${regraSql("TOLERANCIA_MIN", "m.regra_versao", "m.funcao")} * interval '1 minute' < :agora`;
const CORRENDO = "m.inicio_em <= :agora AND m.fim_em > :agora";
/** Map missão → { chegaram, semCheckin }, só das missões da página. */
async function presencas(ids) {
  if (!ids.length) return new Map();
  const linhas = await sequelize.query(`SELECT m.id AS missao, p.conta_id AS conta, a.nome, p.entrada_em IS NOT NULL AS chegou, floor(extract(epoch FROM CAST(:agora AS timestamptz) - m.inicio_em) / 60)::int AS minutos
    FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN autonomos a ON a.conta_id = p.conta_id WHERE m.id IN (:ids) AND ${DENTRO} AND (p.entrada_em IS NOT NULL OR (${ATRASADA})) ORDER BY a.nome, p.conta_id`, { replacements: { ids, agora: agora() }, type: QueryTypes.SELECT });
  const de = new Map(ids.map((id) => [id, { chegaram: 0, semCheckin: [] }]));
  for (const l of linhas) if (l.chegou) de.get(l.missao).chegaram += 1; else de.get(l.missao).semCheckin.push({ conta: l.conta, nome: l.nome, minutos: l.minutos });
  return de;
}
/** Para o Início: missões acontecendo com alguém que não chegou, e quantas pessoas. */
export async function contarSemCheckin() {
  const [l] = await sequelize.query(`SELECT count(DISTINCT m.id)::int AS missoes, count(*)::int AS pessoas FROM missoes m JOIN participacoes p ON p.missao_id = m.id WHERE ${CORRENDO} AND ${ATRASADA}`, { replacements: { agora: agora() }, type: QueryTypes.SELECT });
  return l;
}
const GENTE = `CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE ${DENTRO})::int AS gente, count(*) FILTER (WHERE ${FEITA})::int AS feitas, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas, coalesce(sum(${GANHO}) FILTER (WHERE ${FEITA}), 0)::bigint AS ganho
  FROM participacoes p WHERE p.missao_id = m.id) g`;

/** `conta`: as missões em que a pessoa está ou esteve, inclusive as que faltou ou de que saiu. */
export async function listarMissoes({ quando, conta, empresa, funcao: role, de, ate, comVaga, semCheckin, busca, limite, cursor }) {
  const onde = [QUANDO[quando], conta && "EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = m.id AND p.conta_id = :conta)", empresa && "m.empresa_id = :empresa", role && "m.funcao = :role", de && "m.dia >= :de", ate && "m.dia <= :ate", comVaga && "m.cancelada_em IS NULL AND m.inicio_em > :agora AND m.vagas > g.gente",
    semCheckin && `EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = m.id AND ${ATRASADA})`].filter(Boolean);
  const valores = { conta, empresa, role, de, ate, agora: agora(), limite, cursor };
  palavras(busca).forEach((palavra, i) => {
    valores[`p${i}`] = contem(palavra);
    onde.push(`(${semAcentoSql("e.nome")} LIKE :p${i} OR ${semAcentoSql("u.nome")} LIKE :p${i} OR EXISTS (SELECT 1 FROM participacoes p JOIN autonomos a ON a.conta_id = p.conta_id WHERE p.missao_id = m.id AND ${semAcentoSql("a.nome")} LIKE :p${i}))`);
  });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT });
  const DE = `FROM missoes m JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id ${GENTE} WHERE ${onde.join(" AND ")}`;
  const ordem = quando === "proximas" || quando === "acontecendo" ? "ASC" : "DESC";
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT m.id, m.funcao, m.dia::text AS dia, m.inicio_min, m.duracao_min, m.inicio_em, m.fim_em, m.cancelada_em, m.vagas, m.valor_hora_centavos, m.paga_antes, e.id AS empresa_id, e.nome AS empresa, u.id AS unidade_id, u.nome AS unidade, g.* ${DE} ORDER BY m.inicio_em ${ordem}, m.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${DE}`),
  ]);
  const presenca = await presencas(linhas.map((l) => l.id));
  return emPartes(linhas.map((l) => ({
    id: l.id, state: situacaoDe(l), role: l.funcao, name: funcao(l.funcao)?.nome ?? l.funcao, date: l.dia, start: l.inicio_min / 60, hours: l.duracao_min / 60, rate: reais(l.valor_hora_centavos), seats: l.vagas,
    reservadas: l.gente, feitas: l.feitas, faltas: l.faltas, ...presenca.get(l.id), valor: reais(l.ganho), prepaid: l.paga_antes, empresa: { id: l.empresa_id, nome: l.empresa }, unidade: { id: l.unidade_id, nome: l.unidade },
  })), total, { limite, cursor });
}
/** Quem cancelou e por quê. `motivo` vazio: a empresa não disse, ou foi antes de a API perguntar. */
async function cancelamentoDe(m) {
  if (!m.canceladaEm) return null;
  const [a] = await sequelize.query("SELECT g.nome FROM auditoria a LEFT JOIN gestores g ON g.conta_id = a.conta_id AND g.empresa_id = :empresa WHERE a.alvo = :id AND a.acao = 'missao.cancelar' ORDER BY a.em DESC LIMIT 1", { replacements: { id: m.id, empresa: m.empresaId }, type: QueryTypes.SELECT });
  return { em: m.canceladaEm, por: a?.nome ?? "", motivo: m.canceladaMotivo };
}
/** Mostra quem trabalhou: fica registrado. O código da entrada não sai daqui. */
export async function verMissao(equipe, id, ip) {
  const m = await Missao.findByPk(id, { include: COM_GENTE });
  if (!m) throw naoExiste("Não encontramos esta missão.");
  await Auditoria.create({ contaId: equipe.id, acao: "missao.abrir", alvo: id, ip });
  const { code, ...missao } = paraEmpresa(m);
  return { ...missao, cancelamento: await cancelamentoDe(m), state: situacaoDe({ cancelada_em: m.canceladaEm, inicio_em: m.inicioEm, fim_em: m.fimEm }), empresa: { id: m.empresaId, nome: m.empresa.nome }, unidade: { id: m.unidadeId, nome: m.unidade.nome },
    casos: m.participacoes.map((p) => ({ id: p.id, person: p.contaId, status: p.situacao })) };
}
