/**
 * A taxa do Ponto União, em centavos inteiros. A empresa paga por cima do valor da pessoa, e só ela vê.
 * A porcentagem é a do dia da publicação e fica gravada na missão: mudar a regra não mexe no que já foi publicado.
 * Arredonda por pessoa. Devolução e hora extra são a diferença entre dois custos, para nunca sobrar nem faltar um centavo.
 */
import { centavosDe } from "./horas.js";

/** Em centésimos de porcentagem, para 1,85 não virar 1,8499. */
export const taxaDe = (centavos, pct) => Math.round((centavos * Math.round((pct ?? 0) * 100)) / 10_000);
export const comTaxa = (centavos, pct) => centavos + taxaDe(centavos, pct);
/** O que a empresa paga por uma pessoa que trabalha estes minutos. */
export const custoDe = (missao, minutos) => comTaxa(centavosDe(minutos, missao.valorHoraCentavos), missao.taxaPct);
