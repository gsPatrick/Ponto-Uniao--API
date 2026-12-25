/**
 * Missões seguidas na mesma unidade. Só a conta: quem chama busca as missões da pessoa ali.
 * Missão: { dia: "AAAA-MM-DD", inicioMin, duracaoMin }. Um dia inteiro sem missão entre duas recomeça a conta.
 */
import { somarDias } from "./tempo.js";

const PROCURA_DIAS = 366;
/** A que passa da meia-noite ocupa também o dia seguinte. */
const ultimoDia = (m) => somarDias(m.dia, Math.floor((m.inicioMin + m.duracaoMin - 1) / 1440));

/** As missões seguidas em volta de `nova`, ela inclusive. Emenda o que vem antes com o que vem depois. */
export function sequenciaCom(missoes, nova, pausaDias) {
  const todas = [...missoes, nova].sort((a, b) => a.dia.localeCompare(b.dia) || a.inicioMin - b.inicioMin);
  let atual = [], fim = "";
  for (const m of todas) {
    if (atual.length && m.dia > somarDias(fim, pausaDias)) {
      if (atual.includes(nova)) return atual;
      atual = [];
    }
    fim = atual.length && fim > ultimoDia(m) ? fim : ultimoDia(m);
    atual.push(m);
  }
  return atual;
}
/** null se `nova` cabe, ou se o limite está desligado (`max` 0). Se não, { max, volta }: o primeiro dia, depois dela, em que a pessoa pode ter missão ali. */
export function passaDasSeguidas(missoes, nova, { max, pausaDias }) {
  if (!max) return null; // 0 desliga o limite
  const cabe = (m) => sequenciaCom(missoes, m, pausaDias).length <= max;
  if (cabe(nova)) return null;
  for (let n = 1; n <= PROCURA_DIAS; n++) {
    const dia = somarDias(nova.dia, n);
    if (cabe({ dia, inicioMin: 0, duracaoMin: 60 })) return { max, volta: dia };
  }
  return { max, volta: null };
}
