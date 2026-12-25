/** O valor de uma regra na versão que está gravada na linha, dentro do SQL. Uma consulta só, por mais linhas que haja. */
import { completar } from "../config/regras-versoes.js";

const TIPO = { number: "numeric", boolean: "boolean", string: "text" };
/** regraSql("CONFIRMA_ATE_H", "p.regra_versao") → número. Só para regra que é número, texto ou sim e não. */
export function regraSql(regra, coluna) {
  const inicial = completar({})[regra], tipo = TIPO[typeof inicial];
  if (!tipo || !/^[a-z_.]+$/.test(coluna)) throw new Error(`regraSql não serve para ${regra} em ${coluna}`);
  return `(SELECT coalesce((rv.valores->>'${regra}')::${tipo}, '${inicial}'::${tipo}) FROM regras_versoes rv WHERE rv.versao = ${coluna})`;
}
