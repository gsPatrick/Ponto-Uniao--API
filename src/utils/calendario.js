/** Datas do dinheiro: dia do repasse, meses e vencimento. Tudo em texto, "AAAA-MM-DD" ou "AAAA-MM". */
import { feriadoDe } from "../config/conteudo/feriados.js";
import { REPASSE_DIA_SEMANA, REPASSE_FERIADO } from "../config/regras.js";
import { ehDiaUtil } from "./dia-util.js";
import { diaDaSemana, diaEm, momentoEm, somarDias } from "./tempo.js";

/**
 * Igual ao front (lib/advance.js) e ao banco (repasse_depois_de): na própria sexta, o próximo Pix já é o da outra semana.
 * `feriado`, quando o dia cai em um: "depois" vai para o próximo dia útil, "antes" para o anterior e "manter" não muda.
 */
export function proximoRepasse(hoje, dia = REPASSE_DIA_SEMANA, feriado = REPASSE_FERIADO) {
  const base = somarDias(hoje, ((dia - diaDaSemana(hoje) + 7) % 7) || 7);
  if (feriado === "manter" || !feriadoDe(base)) return base;
  let d = base;
  do d = somarDias(d, feriado === "antes" ? -1 : 1); while (!ehDiaUtil(d));
  return d > hoje ? d : proximoRepasse(base, dia, feriado); // o dia útil anterior já passou ou é hoje
}
const indiceDoMes = (mes) => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1;
export function mesMais(mes, n) {
  const i = indiceDoMes(mes) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
/** -1 é o mês passado. */
export const mesesEntre = (mes, atual) => indiceDoMes(mes) - indiceDoMes(atual);
export const vencimentoDe = (competencia, dia) => `${mesMais(competencia, 1)}-${String(dia).padStart(2, "0")}`;
/** "2026-11" → "Novembro de 2026" */
export function nomeDoMes(mes) {
  const nome = new Date(`${mes}-01T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });
  return nome[0].toUpperCase() + nome.slice(1);
}
export const diasEntre = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);
export const diaMes = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
/** "28 de dezembro" */
export const diaPorExtenso = (dia) => new Date(`${dia}T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "numeric", month: "long" });
/** "24 de dezembro, 14h32" */
export const momentoPorExtenso = (quando) => `${diaPorExtenso(diaEm(quando))}, ${momentoEm(quando).slice(11).replace(":", "h")}`;
