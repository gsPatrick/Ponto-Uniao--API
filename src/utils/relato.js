/** De "08:10 às 12:00" para os minutos que contam, igual à folha de horários do front. */
import { minutosTrabalhados } from "./horas.js";
import { entre, momentoEm, relogioDe } from "./tempo.js";

const MIN = 6e4;
const MEIO_DIA = 720;
/** "08:10" de um instante, no fuso da missão. */
export const relogio = (missao, quando) => momentoEm(quando, missao.fuso).slice(11);

/** A chegada fica no dia mais perto do início: 23:50 para uma missão das 0h é a noite anterior. */
export function instantesDoRelato(missao, from, to) {
  const depois = entre(relogioDe(missao.inicioMin), from);
  const entrada = new Date(missao.inicioEm.getTime() + (depois > MEIO_DIA ? depois - 1440 : depois) * MIN);
  return { entrada, saida: new Date(entrada.getTime() + entre(from, to) * MIN) };
}
export const minutosDoRelato = (missao, p, from, to) => (entre(from, to) ? minutosTrabalhados(missao, p, instantesDoRelato(missao, from, to)) : 0);
