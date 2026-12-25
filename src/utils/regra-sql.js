/**
 * O valor de uma regra na versão que está gravada na linha, dentro do SQL. A tabela de versões é lida uma vez por consulta, e não uma por linha:
 * abrir `valores` em cada missão custava mais que todo o resto da busca. Versão que não existe dá NULL.
 */
import { completar, POR_FUNCAO } from "../config/regras-versoes.js";

const TIPO = { number: "numeric", boolean: "boolean", string: "text" };
const GERAL = (regra, inicial, coluna) => `((SELECT jsonb_object_agg(rv.versao, coalesce(rv.valores->>'${regra}', '${inicial}')) FROM regras_versoes rv)->>${coluna}::text)`;
/** Só as exceções entram na tabela: sem nenhuma, ela fica vazia e o geral vale. */
const DA_FUNCAO = (regra, coluna, funcao) => `((SELECT jsonb_object_agg(rv.versao || '/' || (fx->>'id'), fx->'regras'->>'${regra}') FROM regras_versoes rv, jsonb_array_elements(coalesce(rv.valores->'FUNCOES', '[]'::jsonb)) fx WHERE fx->'regras'->>'${regra}' IS NOT NULL)->>(${coluna}::text || '/' || ${funcao}))`;
/**
 * regraSql("TOLERANCIA_MIN", "m.regra_versao", "m.funcao") → número. Só para regra que é número, texto ou sim e não.
 * A coluna da função é obrigatória nas regras de POR_FUNCAO: sem ela, a exceção seria esquecida.
 */
export function regraSql(regra, coluna, funcao) {
  const inicial = completar({})[regra], tipo = TIPO[typeof inicial];
  if (!tipo || !/^("[A-Za-z]+"\.|[a-z_]+\.)?[a-z_]+$/.test(coluna) || (funcao && !/^[a-z_.]+$/.test(funcao))) throw new Error(`regraSql não serve para ${regra} em ${coluna}`);
  if (POR_FUNCAO.includes(regra) !== !!funcao) throw new Error(`${regra} ${funcao ? "não tem" : "pode ter"} exceção por função: confira o terceiro argumento de regraSql`);
  const geral = GERAL(regra, inicial, coluna);
  return funcao ? `coalesce(${DA_FUNCAO(regra, coluna, funcao)}, ${geral})::${tipo}` : `${geral}::${tipo}`;
}
/** Se a função pedia curso quando a missão foi publicada. */
export const pedeCursoSql = (coluna, funcao) => `coalesce(((SELECT jsonb_object_agg(rv.versao || '/' || (fx->>'id'), true) FROM regras_versoes rv, jsonb_array_elements(coalesce(rv.valores->'FUNCOES', '[]'::jsonb)) fx WHERE (fx->>'curso')::boolean)->>(${coluna}::text || '/' || ${funcao}))::boolean, false)`;
