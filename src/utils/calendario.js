/** Datas do dinheiro: dia do repasse, meses e vencimento. Tudo em texto, "AAAA-MM-DD" ou "AAAA-MM". */
import { FATURA_VENCE_DIA, REPASSE_DIA_SEMANA } from "../config/regras.js";
import { diaDaSemana, diaEm, momentoEm, somarDias } from "./tempo.js";

/** Igual ao front: na própria sexta, o próximo Pix já é o da outra semana. */
export const proximoRepasse = (hoje) => somarDias(hoje, ((REPASSE_DIA_SEMANA - diaDaSemana(hoje) + 7) % 7) || 7);
/** O dia de repasse mais recente, hoje inclusive: a tarefa atrasada ainda fecha a semana certa. */
export const ultimoRepasse = (hoje) => somarDias(hoje, -((diaDaSemana(hoje) - REPASSE_DIA_SEMANA + 7) % 7));
const indiceDoMes = (mes) => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1;
export function mesMais(mes, n) {
  const i = indiceDoMes(mes) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
/** -1 é o mês passado. */
export const mesesEntre = (mes, atual) => indiceDoMes(mes) - indiceDoMes(atual);
export const vencimentoDe = (competencia) => `${mesMais(competencia, 1)}-${String(FATURA_VENCE_DIA).padStart(2, "0")}`;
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
