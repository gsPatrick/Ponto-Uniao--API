/** O que a pessoa tem e o que a missão pede. Mesmos critérios de lib/worker.js e lib/rules.js do front. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { CONQUISTAS, nomeCurso } from "./missoes.constants.js";

/**
 * { nota, feitas, faltas, presenca, cursos, conquistas }
 * nota: média das lojas com uma casa, 0 se ninguém avaliou. presenca: 0 a 100, null para quem ainda não tem história.
 * cursos: ["caixa"]. conquistas: { confianca, pontual }.
 */
export async function fichaDe(contaId, transaction) {
  const [f] = await sequelize.query(`
    SELECT coalesce(round(avg(p.nota_pessoa), 1), 0)::float8 AS nota,
      count(*) FILTER (WHERE p.situacao = 'finalizada')::int AS feitas,
      count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas,
      (SELECT coalesce(json_agg(c.curso ORDER BY c.em), '[]') FROM cursos_feitos c WHERE c.conta_id = $contaId) AS cursos
    FROM participacoes p WHERE p.conta_id = $contaId`, { bind: { contaId }, type: QueryTypes.SELECT, transaction });
  const taxa = f.feitas / Math.max(1, f.feitas + f.faltas);
  return {
    ...f, presenca: f.feitas + f.faltas ? Math.round(taxa * 100) : null,
    // A taxa crua decide: 94,6% aparece como 95%, mas ainda não chegou lá.
    conquistas: { confianca: f.nota >= 4.5 && f.feitas >= 10, pontual: taxa >= 0.95 && f.feitas >= 5 },
  };
}
const unicos = (lista) => [...new Set(lista.filter(Boolean))];
export const cursosPedidos = (m) => unicos([funcao(m.funcao).curso && m.funcao, ...(m.exige?.trainings || [])]);
const conquistasPedidas = (m) => unicos([funcao(m.funcao).conquista, m.exige?.seal]);

export function oQueFalta(m, ficha) {
  const falta = {
    cursos: cursosPedidos(m).filter((c) => !ficha.cursos.includes(c)),
    conquista: conquistasPedidas(m).find((c) => !ficha.conquistas[c]) || "",
    nota: !!m.exige?.rating && ficha.nota < m.exige.rating,
  };
  return { ...falta, pronto: !falta.cursos.length && !falta.conquista && !falta.nota };
}
const numero = (n) => n.toLocaleString("pt-BR");
/** A lista "O que esta missão pede", como em MissionNeeds. */
export function requisitos(m, ficha) {
  const { nota, feitas, presenca, cursos, conquistas } = ficha;
  const tem = [nota ? `nota ${numero(nota)}` : "ainda sem nota", `${feitas} ${feitas === 1 ? "missão feita" : "missões feitas"}`, presenca !== null && `${presenca}% de presença`].filter(Boolean).join(", ");
  return [
    ...cursosPedidos(m).map((id) => ({ id: `curso-${id}`, ok: cursos.includes(id), name: `Curso: ${nomeCurso(id)}`, text: cursos.includes(id) ? "Concluído" : "É curto e você faz aqui no aplicativo." })),
    ...conquistasPedidas(m).map((id) => ({ id: `conquista-${id}`, ok: conquistas[id], name: `Conquista: ${CONQUISTAS[id].nome}`, text: conquistas[id] ? "Você já tem" : `${CONQUISTAS[id].texto}. Você tem: ${tem}.` })),
    ...(m.exige?.rating ? [{ id: "nota", ok: nota >= m.exige.rating, name: `Nota ${numero(m.exige.rating)} ou mais`, text: nota ? `Sua nota é ${numero(nota)}.` : "Você ainda não tem nota. Ela vem com as primeiras missões." }] : []),
  ];
}
