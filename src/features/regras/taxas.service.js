/** As porcentagens da taxa da empresa que nenhum texto pode ter escritas à mão: a de sempre, a de agora e as que uma função tem diferente. */
import { FUNCOES } from "../../config/funcoes.js";
import { TAXA_MISSAO_PCT } from "../../config/regras.js";

const DE_SEMPRE = 10; // trocar a taxa não libera a antiga: é ela que as pessoas lembram
export const taxasDaEmpresa = (valores = { TAXA_MISSAO_PCT, FUNCOES }) => [...new Set([DE_SEMPRE, valores.TAXA_MISSAO_PCT, ...valores.FUNCOES.map((f) => f.regras?.TAXA_MISSAO_PCT)])].filter((t) => t > 0);
