/** A conta do valor, igual a workedHours() do front, em minutos e centavos inteiros. */
import { regrasDe } from "../config/regras-versoes.js";

const MIN = 6e4;
export const centavosDe = (minutos, valorHoraCentavos) => Math.round((minutos * valorHoraCentavos) / 60);
export const reais = (centavos) => Number(centavos) / 100;
export const paraCentavos = (valor) => Math.round(valor * 100);
/** O combinado com esta pessoa, com a hora extra que ela aceitou. */
export const combinado = (missao, p) => missao.duracaoMin + (p?.extraEstado === "aceita" ? p.extraMin : 0);
export function minutosTrabalhados(missao, p, { entrada = p.entradaEm, saida = p.saidaEm } = {}) {
  const total = combinado(missao, p);
  if (!entrada || !saida) return total;
  const inicio = missao.inicioEm.getTime();
  const real = Math.max(0, Math.min(saida.getTime(), inicio + total * MIN) - Math.max(entrada.getTime(), inicio)) / MIN;
  // A tolerância é a da missão, e não a de hoje.
  return real >= total - regrasDe(missao.regraVersao, missao.funcao).TOLERANCIA_MIN ? total : Math.round(real);
}
