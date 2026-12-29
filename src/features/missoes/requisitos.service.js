/** O que a pessoa tem e o que a missão pede. Mesmos critérios de lib/worker.js e lib/rules.js do front. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { regra } from "../../config/regras.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { cursoDaLista } from "../../config/conteudo/cursos.js";
import { comoFazer } from "../../config/conteudo/como-fazer.js";
import { textoDoSelo } from "../../config/conteudo/conquistas.js";
import { sequelize } from "../../models/index.js";
import { pesosDe } from "../reputacao/pesos.service.js";
import { CONQUISTAS, nomeCurso } from "./missoes.constants.js";

/**
 * { nota, feitas, faltas, presenca, cursos, conquistas }
 * nota: média das lojas com uma casa, 0 se ninguém avaliou. presenca: 0 a 100, null para quem ainda não tem história.
 * cursos: ["caixa"]. conquistas: { confianca, pontual }.
 */
/** A taxa crua decide: 94,6% aparece como 95%, mas ainda não chegou lá. `r`: as regras da missão, ou as de agora. */
export const selosDe = ({ nota, feitas, faltas }, r = regra) => ({
  confianca: nota >= r.SELO_CONFIANCA_NOTA && feitas >= r.SELO_CONFIANCA_MISSOES,
  pontual: feitas * 100 >= r.SELO_PONTUAL_PCT * (feitas + faltas) && feitas >= r.SELO_PONTUAL_MISSOES,
});
/** Cada missão segue os critérios do dia em que foi publicada. */
const daMissao = (m) => (m.regraVersao ? regrasDe(m.regraVersao) : regra);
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
    conquistas: selosDe(f), pesos: await pesosDe(contaId, transaction),
  };
}
const unicos = (lista) => [...new Set(lista.filter(Boolean))];
/** A função como era quando a missão foi publicada: curso ou conquista pedidos depois não valem para ela. */
const funcaoDela = (m) => (m.regraVersao && regrasDe(m.regraVersao).FUNCOES.find((f) => f.id === m.funcao)) || funcao(m.funcao);
export const cursosPedidos = (m) => unicos([funcaoDela(m).curso && m.funcao, ...(m.exige?.trainings || [])]);
export const conquistasPedidas = (m) => unicos([funcaoDela(m).conquista, m.exige?.seal]);

export function oQueFalta(m, ficha) {
  const tem = selosDe(ficha, daMissao(m));
  const falta = {
    cursos: cursosPedidos(m).filter((c) => !ficha.cursos.includes(c)),
    conquista: conquistasPedidas(m).find((c) => !tem[c]) || "",
    nota: !!m.exige?.rating && ficha.nota < m.exige.rating,
  };
  return { ...falta, pronto: !falta.cursos.length && !falta.conquista && !falta.nota };
}
const numero = (n) => n.toLocaleString("pt-BR");
/** A lista "O que esta missão pede", como em MissionNeeds. */
export function requisitos(m, ficha) {
  const { nota, feitas, presenca, cursos } = ficha, r = daMissao(m), conquistas = selosDe(ficha, r);
  const tem = [nota ? `nota ${numero(nota)}` : "ainda sem nota", `${feitas} ${feitas === 1 ? "missão feita" : "missões feitas"}`, presenca !== null && `${presenca}% de presença`].filter(Boolean).join(", ");
  return [
    ...cursosPedidos(m).map((id) => ({ id: `curso-${id}`, ok: cursos.includes(id), name: `Curso: ${nomeCurso(id)}`, text: cursos.includes(id) ? "Concluído" : comoFazer(cursoDaLista(id)) })),
    ...conquistasPedidas(m).map((id) => ({ id: `conquista-${id}`, ok: conquistas[id], name: `Conquista: ${CONQUISTAS[id].nome}`, text: conquistas[id] ? "Você já tem" : `${textoDoSelo(id, r)}. Você tem: ${tem}.` })),
    ...(m.exige?.rating ? [{ id: "nota", ok: nota >= m.exige.rating, name: `Nota ${numero(m.exige.rating)} ou mais`, text: nota ? `Sua nota é ${numero(nota)}.` : "Você ainda não tem nota. Ela vem com as primeiras missões." }] : []),
  ];
}
