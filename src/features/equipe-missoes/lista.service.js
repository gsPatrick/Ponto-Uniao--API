/** Todas as missões, de todas as empresas, e uma por dentro. */
import { QueryTypes } from "sequelize";
import { funcao, FUNCOES } from "../../config/funcoes.js";
import { Auditoria, Missao, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { contem, palavras, semAcento, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { regraSql } from "../../utils/regra-sql.js";
import { DENTRO, FEITA, GANHO } from "../../utils/valor-sql.js";
import { paraEmpresa } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";

const QUANDO = {
  proximas: "m.cancelada_em IS NULL AND m.inicio_em > :agora", acontecendo: "m.cancelada_em IS NULL AND m.inicio_em <= :agora AND m.fim_em > :agora",
  encerradas: "m.cancelada_em IS NULL AND m.fim_em <= :agora", canceladas: "m.cancelada_em IS NOT NULL", todas: "true",
  // As três abas da tela. Toda missão está em uma só: a cancelada, nas passadas, mesmo a de hoje.
  hoje: "m.cancelada_em IS NULL AND m.dia = :hoje", depois: "m.cancelada_em IS NULL AND m.dia > :hoje", passadas: "(m.cancelada_em IS NOT NULL OR m.dia < :hoje)",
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
/** Onde a pessoa estava na entrada, por último e na saída. Vazia: ela não deixou, ou o prazo de guarda passou. */
const POSICOES = `coalesce((SELECT json_agg(json_build_object('momento', o.momento, 'latitude', o.latitude, 'longitude', o.longitude, 'km', o.km, 'em', o.em) ORDER BY o.em DESC) FROM posicoes_missao o WHERE o.participacao_id = p.id), '[]'::json) AS posicoes`;
/** Map missão → quem está ou esteve nela, para a busca por pessoa e a folha da tela. Quem saiu a tempo ou perdeu o lugar não entra. `caso`: a participação, que abre /missoes/casos/:id. */
async function equipes(ids) {
  const de = new Map(ids.map((id) => [id, []]));
  if (ids.length) for (const { missao, ...l } of await sequelize.query(`SELECT p.missao_id AS missao, p.id AS caso, p.conta_id AS conta, a.nome, p.situacao AS status, ${POSICOES} FROM participacoes p JOIN autonomos a ON a.conta_id = p.conta_id WHERE p.missao_id IN (:ids) AND ${DENTRO} ORDER BY a.nome, p.id`, { replacements: { ids }, type: QueryTypes.SELECT })) de.get(missao).push(l);
  return de;
}
/** Para o Início: missões acontecendo com alguém que não chegou, e quantas pessoas. */
export async function contarSemCheckin() {
  const [l] = await sequelize.query(`SELECT count(DISTINCT m.id)::int AS missoes, count(*)::int AS pessoas FROM missoes m JOIN participacoes p ON p.missao_id = m.id WHERE ${CORRENDO} AND ${ATRASADA}`, { replacements: { agora: agora() }, type: QueryTypes.SELECT });
  return l;
}
const GENTE = `CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE ${DENTRO})::int AS gente, count(*) FILTER (WHERE ${FEITA})::int AS feitas, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas, count(*) FILTER (WHERE ${ATRASADA} AND ${CORRENDO})::int AS sem, coalesce(sum(${GANHO}) FILTER (WHERE ${FEITA}), 0)::bigint AS ganho
  FROM participacoes p WHERE p.missao_id = m.id) g`;

/** O que a folha da missão conta sem precisar abrir uma por uma: a última reserva e quem cancelou. */
const CONTADO = `(SELECT max(h.em) FROM participacao_historico h JOIN participacoes p ON p.id = h.participacao_id WHERE p.missao_id = m.id AND h.para = 'reservada') AS reservada,
  CASE WHEN m.cancelada_em IS NOT NULL THEN (SELECT gc.nome FROM auditoria a LEFT JOIN gestores gc ON gc.conta_id = a.conta_id AND gc.empresa_id = m.empresa_id WHERE a.alvo = m.id::text AND a.acao = 'missao.cancelar' ORDER BY a.em DESC LIMIT 1) END AS cancelou`;
/** O filtro inteiro, e não só a página: os números dos botões e a frase ao lado da soma. `lugares`: os que ainda dá para reservar. */
const RESUMO = `count(*)::int AS todas, count(*) FILTER (WHERE ${QUANDO.acontecendo})::int AS agora, count(*) FILTER (WHERE g.sem > 0)::int AS checkin, count(*) FILTER (WHERE ${QUANDO.proximas} AND m.vagas > g.gente)::int AS abertas, count(*) FILTER (WHERE g.faltas > 0)::int AS faltas, count(*) FILTER (WHERE ${QUANDO.canceladas})::int AS canceladas,
  coalesce(sum(g.sem), 0)::int AS "pessoasSemCheckin", coalesce(sum(greatest(m.vagas - g.gente, 0)) FILTER (WHERE ${QUANDO.proximas}), 0)::int AS lugares, coalesce(sum(g.faltas), 0)::int AS "totalDeFaltas"`;
/** `conta`: as missões em que a pessoa está ou esteve, inclusive as que faltou ou de que saiu. */
export async function listarMissoes({ quando, conta, empresa, funcao: role, de, ate, comVaga, semCheckin, comFalta, resumo, busca, limite, cursor }) {
  const onde = [QUANDO[quando], conta && "EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = m.id AND p.conta_id = :conta)", empresa && "m.empresa_id = :empresa", role && "m.funcao = :role", de && "m.dia >= :de", ate && "m.dia <= :ate", comVaga && "m.cancelada_em IS NULL AND m.inicio_em > :agora AND m.vagas > g.gente", comFalta && "g.faltas > 0",
    semCheckin && ["hoje", "depois", "passadas"].includes(quando) && "g.sem > 0", // como no Início: só enquanto a missão acontece
    semCheckin && `EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = m.id AND ${ATRASADA})`].filter(Boolean);
  const valores = { conta, empresa, role, de, ate, agora: agora(), hoje: diaEm(agora()), limite, cursor };
  palavras(busca).forEach((palavra, i) => {
    valores[`p${i}`] = contem(palavra);
    valores[`f${i}`] = [...FUNCOES.filter((f) => semAcento(f.nome).includes(palavra)).map((f) => f.id), ""];
    onde.push(`(m.funcao IN (:f${i}) OR ${semAcentoSql("e.nome")} LIKE :p${i} OR ${semAcentoSql("u.nome")} LIKE :p${i} OR EXISTS (SELECT 1 FROM participacoes p JOIN autonomos a ON a.conta_id = p.conta_id WHERE p.missao_id = m.id AND ${semAcentoSql("a.nome")} LIKE :p${i}))`);
  });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT });
  const DE = `FROM missoes m JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id ${GENTE} WHERE ${onde.join(" AND ")}`;
  const ordem = ["proximas", "acontecendo", "hoje", "depois"].includes(quando) ? "ASC" : "DESC";
  const [linhas, [{ total }], [conta1]] = await Promise.all([
    consultar(`SELECT m.id, m.funcao, m.taxa_pct, m.dia::text AS dia, m.inicio_min, m.duracao_min, m.inicio_em, m.fim_em, m.cancelada_em, m.vagas, m.valor_hora_centavos, m.paga_antes, m.criado_em, m.cancelada_motivo, ${CONTADO}, e.id AS empresa_id, e.nome AS empresa, u.id AS unidade_id, u.nome AS unidade, g.* ${DE} ORDER BY m.inicio_em ${ordem}, m.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${DE}`), resumo ? consultar(`SELECT ${RESUMO} ${DE}`) : [],
  ]);
  const ids = linhas.map((l) => l.id), [presenca, equipe] = await Promise.all([presencas(ids), equipes(ids)]);
  return { ...emPartes(linhas.map((l) => ({
    id: l.id, taxa: l.taxa_pct ?? 0, state: situacaoDe(l), role: l.funcao, name: funcao(l.funcao)?.nome ?? l.funcao, date: l.dia, start: l.inicio_min / 60, hours: l.duracao_min / 60, rate: reais(l.valor_hora_centavos), seats: l.vagas,
    reservadas: l.gente, feitas: l.feitas, faltas: l.faltas, ...presenca.get(l.id), equipe: equipe.get(l.id), publicadaEm: l.criado_em, ultimaReservaEm: l.reservada, cancelamento: l.cancelada_em ? { em: l.cancelada_em, por: l.cancelou ?? "", motivo: l.cancelada_motivo ?? "" } : null, valor: reais(l.ganho), prepaid: l.paga_antes, empresa: { id: l.empresa_id, nome: l.empresa }, unidade: { id: l.unidade_id, nome: l.unidade },
  })), total, { limite, cursor }), ...(resumo && { resumo: conta1 }) };
}
/** Quem cancelou e por quê. `motivo` vazio: a empresa não disse, ou foi antes de a API perguntar. */
async function cancelamentoDe(m) {
  if (!m.canceladaEm) return null;
  const [a] = await sequelize.query("SELECT g.nome FROM auditoria a LEFT JOIN gestores g ON g.conta_id = a.conta_id AND g.empresa_id = :empresa WHERE a.alvo = :id AND a.acao = 'missao.cancelar' ORDER BY a.em DESC LIMIT 1", { replacements: { id: m.id, empresa: m.empresaId }, type: QueryTypes.SELECT });
  return { em: m.canceladaEm, por: a?.nome ?? "", motivo: m.canceladaMotivo };
}
/** Quem ainda não chegou, com os minutos, e o que o histórico guarda para a linha do tempo: a última reserva. `notaContestada`: a que espera a equipe. */
async function maisDaMissao(m) {
  const [presenca, [h]] = await Promise.all([presencas([m.id]), sequelize.query(`SELECT (SELECT max(h.em) FROM participacao_historico h JOIN participacoes p ON p.id = h.participacao_id WHERE p.missao_id = :id AND h.para = 'reservada') AS reservada,
    (SELECT c.id FROM contestacoes c JOIN participacoes p ON p.id = c.participacao_id WHERE p.missao_id = :id AND c.tipo = 'nota' AND c.situacao = 'analise' ORDER BY c.criado_em LIMIT 1) AS nota`, { replacements: { id: m.id }, type: QueryTypes.SELECT })]);
  return { ...presenca.get(m.id), ultimaReservaEm: h.reservada, notaContestada: h.nota };
}
/** Mostra quem trabalhou: fica registrado. O código da entrada não sai daqui. */
export async function verMissao(equipe, id, ip) {
  const m = await Missao.findByPk(id, { include: COM_GENTE });
  if (!m) throw naoExiste("Não encontramos esta missão.");
  await Auditoria.create({ contaId: equipe.id, acao: "missao.abrir", alvo: id, ip });
  const { code, ...missao } = paraEmpresa(m);
  return { ...missao, cancelamento: await cancelamentoDe(m), state: situacaoDe({ cancelada_em: m.canceladaEm, inicio_em: m.inicioEm, fim_em: m.fimEm }), empresa: { id: m.empresaId, nome: m.empresa.nome }, unidade: { id: m.unidadeId, nome: m.unidade.nome },
    publicadaEm: m.criadoEm, ...await maisDaMissao(m), casos: m.participacoes.map((p) => ({ id: p.id, person: p.contaId, status: p.situacao })) };
}
