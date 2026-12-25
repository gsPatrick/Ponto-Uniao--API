/** De "08:10 às 12:00" para os minutos que contam, igual à folha de horários do front (lib/relato.js). */
import { naoPermitido } from "./app-error.js";
import { combinado, minutosTrabalhados } from "./horas.js";
import { diaEm, entre, momentoEm, relogioDe } from "./tempo.js";

const MIN = 6e4, DIA = 1440, MEIO_DIA = 720;
/** Em missão que ocupa quase o dia todo, só chegar até duas horas antes do início ainda é "chegou cedo". */
const CEDO = 120;
/** "08:10" de um instante, no fuso da missão. */
export const relogio = (missao, quando) => momentoEm(quando, missao.fuso).slice(11);

/** Minutos entre o início e a chegada. 23:50 para uma missão das 0h é a noite anterior; 21:00 para uma de 18 horas que começou às 8h é atraso, e não a véspera. */
function chegada(missao, p, from) {
  const depois = entre(relogioDe(missao.inicioMin), from);
  return depois <= MEIO_DIA || (depois < combinado(missao, p) && DIA - depois > CEDO) ? depois : depois - DIA;
}
/** Com a hora extra, a missão pode passar de 24 horas: "08:00 às 08:30" serve para meia hora e para um dia e meia hora. outDay: o dia da saída, que só é pedido quando os dois cabem. */
function tempoInformado(missao, p, entrada, { from, to, outDay }, max) {
  const total = entre(from, to), longo = total + DIA;
  if (outDay) {
    const dias = Math.round((Date.parse(outDay) - Date.parse(diaEm(entrada, missao.fuso))) / 864e5), pedido = Math.round(entre("00:00", to) - entre("00:00", from)) + dias * DIA;
    return [total, longo].includes(pedido) ? pedido : 0;
  }
  if (longo > max) return total;
  if (!total) return longo;
  throw naoPermitido("dia-da-saida", "Esta missão passa de 24 horas. Diga o dia da saída.", { campo: "outDay" });
}
/** relato: { from, to, outDay? }. max: o maior tempo que cabe; sem ele, o combinado com a pessoa. */
export function instantesDoRelato(missao, p, relato, max = combinado(missao, p)) {
  const entrada = new Date(missao.inicioEm.getTime() + chegada(missao, p, relato.from) * MIN), total = tempoInformado(missao, p, entrada, relato, max);
  return { entrada, saida: new Date(entrada.getTime() + total * MIN), total };
}
export function minutosDoRelato(missao, p, relato) {
  const h = instantesDoRelato(missao, p, relato);
  return h.total ? minutosTrabalhados(missao, p, h) : 0;
}
/** O dia da saída só acompanha o relato quando a missão pode chegar a 24 horas. Nas outras, o horário basta. */
export const comDia = (missao, p, outDay) => (outDay && combinado(missao, p) >= DIA ? { outDay } : {});
