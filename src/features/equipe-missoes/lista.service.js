/** Todas as missões, de todas as empresas, e uma por dentro. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Auditoria, Missao, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { DENTRO, FEITA, GANHO } from "../../utils/valor-sql.js";
import { paraEmpresa } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";

const QUANDO = {
  proximas: "m.cancelada_em IS NULL AND m.inicio_em > :agora", acontecendo: "m.cancelada_em IS NULL AND m.inicio_em <= :agora AND m.fim_em > :agora",
  encerradas: "m.cancelada_em IS NULL AND m.fim_em <= :agora", canceladas: "m.cancelada_em IS NOT NULL", todas: "true",
};
const situacaoDe = (l) => (l.cancelada_em ? "cancelada" : l.inicio_em > agora() ? "proxima" : l.fim_em > agora() ? "acontecendo" : "encerrada");
const GENTE = `CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE ${DENTRO})::int AS gente, count(*) FILTER (WHERE ${FEITA})::int AS feitas, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas, coalesce(sum(${GANHO}) FILTER (WHERE ${FEITA}), 0)::bigint AS ganho
  FROM participacoes p WHERE p.missao_id = m.id) g`;

export async function listarMissoes({ quando, empresa, funcao: role, de, ate, comVaga, busca, limite, cursor }) {
  const onde = [QUANDO[quando], empresa && "m.empresa_id = :empresa", role && "m.funcao = :role", de && "m.dia >= :de", ate && "m.dia <= :ate", comVaga && "m.cancelada_em IS NULL AND m.inicio_em > :agora AND m.vagas > g.gente"].filter(Boolean);
  const valores = { empresa, role, de, ate, agora: agora(), limite, cursor };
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
  return emPartes(linhas.map((l) => ({
    id: l.id, state: situacaoDe(l), role: l.funcao, name: funcao(l.funcao)?.nome ?? l.funcao, date: l.dia, start: l.inicio_min / 60, hours: l.duracao_min / 60, rate: reais(l.valor_hora_centavos), seats: l.vagas,
    reservadas: l.gente, feitas: l.feitas, faltas: l.faltas, valor: reais(l.ganho), prepaid: l.paga_antes, empresa: { id: l.empresa_id, nome: l.empresa }, unidade: { id: l.unidade_id, nome: l.unidade },
  })), total, { limite, cursor });
}
/** Mostra quem trabalhou: fica registrado. O código da entrada não sai daqui. */
export async function verMissao(equipe, id, ip) {
  const m = await Missao.findByPk(id, { include: COM_GENTE });
  if (!m) throw naoExiste("Não encontramos esta missão.");
  await Auditoria.create({ contaId: equipe.id, acao: "missao.abrir", alvo: id, ip });
  const { code, ...missao } = paraEmpresa(m);
  return { ...missao, state: situacaoDe({ cancelada_em: m.canceladaEm, inicio_em: m.inicioEm, fim_em: m.fimEm }), empresa: { id: m.empresaId, nome: m.empresa.nome }, unidade: { id: m.unidadeId, nome: m.unidade.nome },
    casos: m.participacoes.map((p) => ({ id: p.id, person: p.contaId, status: p.situacao })) };
}
