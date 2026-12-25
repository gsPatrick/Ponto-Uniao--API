/** Dias em que os bancos funcionam: segunda a sexta, fora feriado nacional, Carnaval e Corpus Christi. */
import { feriadoDe } from "../config/conteudo/feriados.js";
import { diaDaSemana, somarDias } from "./tempo.js";

export const ehDiaUtil = (dia) => ![0, 6].includes(diaDaSemana(dia)) && !feriadoDe(dia);
/** O n-ésimo dia útil depois de `dia`. */
export function somarUteis(dia, n) {
  let d = dia;
  for (let faltam = n; faltam > 0;) { d = somarDias(d, 1); if (ehDiaUtil(d)) faltam -= 1; }
  return d;
}
