/** Vaga que combina com o que a pessoa escolheu. Mesma regra de matches(), em lib/worker.js do front. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { centavosDe } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { kmEntre } from "../../utils/distancia.js";
import { diaDaSemana } from "../../utils/tempo.js";
import { apareceuSql, naJanelaSql, semChoqueSql } from "../missoes/janela.service.js";
import { cursosPedidos } from "../missoes/requisitos.service.js";
import { carregarRegras } from "../regras/regras.service.js";

const OCUPA = "p.situacao NOT IN ('saiu','perdeu')";
/** Abertas, já dentro dos dias em que dá para reservar. `desde`: só as que apareceram para as pessoas depois disso. */
export async function vagasAbertas(desde = new Date(0)) {
  const vagas = await sequelize.query(`SELECT m.id, m.regra_versao AS "regraVersao", m.empresa_id, m.funcao, m.dia, m.inicio_min, m.duracao_min, m.fuso, m.valor_hora_centavos, m.exige, m.inicio_em,
    coalesce(m.latitude, u.latitude) AS latitude, coalesce(m.longitude, u.longitude) AS longitude
  FROM missoes m JOIN unidades u ON u.id = m.unidade_id JOIN empresas e ON e.id = m.empresa_id AND e.situacao <> 'desativada'
  WHERE m.cancelada_em IS NULL AND m.inicio_em > :agora AND ${naJanelaSql(":agora")} AND ${apareceuSql()} >= :desde AND (SELECT count(*) FROM participacoes p WHERE p.missao_id = m.id AND ${OCUPA}) < m.vagas
  ORDER BY m.inicio_em LIMIT 2000`, { replacements: { agora: agora(), desde }, type: QueryTypes.SELECT });
  await carregarRegras(vagas.map((v) => v.regraVersao));
  return vagas;
}

/** O que tira uma vaga da frente destas pessoas: loja que bloqueou ou foi escondida, missão em que já estão e a que bate com outra reserva. */
export async function impedimentos(contas) {
  const linhas = contas.length ? await sequelize.query(`SELECT conta_id, empresa_id::text AS id FROM relacoes WHERE tipo IN ('bloqueado','escondida') AND conta_id IN (:contas)
    UNION ALL SELECT p.conta_id, p.missao_id::text FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id IN (:contas) AND m.inicio_em > :agora AND ${OCUPA}
    UNION ALL SELECT c.id, m.id::text FROM contas c JOIN missoes m ON m.cancelada_em IS NULL AND m.inicio_em > :agora AND ${naJanelaSql(":agora")} WHERE c.id IN (:contas) AND NOT (${semChoqueSql("c.id")})`, { replacements: { contas, agora: agora() }, type: QueryTypes.SELECT }) : [];
  const por = new Map(contas.map((c) => [c, new Set()]));
  for (const l of linhas) por.get(l.conta_id).add(l.id);
  return por;
}
const periodo = (min) => (min < 720 ? "manha" : min < 1080 ? "tarde" : "noite");
const aceita = (lista, valor) => !lista?.length || lista.includes(valor);

/** A mais perto entre as que combinam, até `limiteKm`; null se nenhuma. Sem saber onde a pessoa ou a loja está, não dá para dizer "perto". */
export function maisPerto(vagas, pessoa, prefs, impedida, limiteKm) {
  let melhor = null;
  for (const v of vagas) {
    if (impedida.has(v.id) || impedida.has(v.empresa_id)) continue;
    const km = kmEntre(pessoa, v);
    if (km === null || km > limiteKm || (prefs.distancia && prefs.distancia !== "todas" && km > Number(prefs.distancia)) || (melhor && km >= melhor.km)) continue;
    if (prefs.bloqueados?.includes(v.dia) || centavosDe(v.duracao_min, v.valor_hora_centavos) < Number(prefs.minimo ?? 0) * 100) continue;
    if (!aceita(prefs.funcoes, v.funcao) || !aceita(prefs.dias, String(diaDaSemana(v.dia))) || !aceita(prefs.periodos, periodo(v.inicio_min))) continue;
    const cursos = cursosPedidos(v);
    if (prefs.liberadas && cursos.some((c) => !pessoa.cursos.includes(c))) continue;
    melhor = { ...v, km };
  }
  return melhor;
}
/** As pessoas, com o lugar e os cursos que a conta de cima usa. */
export const pessoasPorPerto = (onde, replacements) => sequelize.query(`SELECT c.id, c.preferencias, a.latitude, a.longitude, coalesce((SELECT array_agg(f.curso) FROM cursos_feitos f WHERE f.conta_id = c.id), '{}') AS cursos
  FROM contas c JOIN autonomos a ON a.conta_id = c.id WHERE ${onde}`, { replacements, type: QueryTypes.SELECT });
