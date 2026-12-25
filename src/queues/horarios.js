/** De quando em quando. Cada função diz qual foi a última hora marcada: rodou antes dela, está na hora de novo. */
import { diaDaSemana, diaEm, instante, mesDe, somarDias } from "../utils/tempo.js";

const noDia = (dia, hora) => instante(dia, hora * 60);
export const aCada = (segundos) => (agora) => new Date(Math.floor(agora / (segundos * 1000)) * segundos * 1000);
export const todoDia = (hora) => (agora) => { const hoje = diaEm(agora), h = noDia(hoje, hora); return h <= agora ? h : noDia(somarDias(hoje, -1), hora); };
export const todaSemana = (dia, hora) => (agora) => {
  const hoje = diaEm(agora), ultimo = somarDias(hoje, -((diaDaSemana(hoje) - dia + 7) % 7)), h = noDia(ultimo, hora);
  return h <= agora ? h : noDia(somarDias(ultimo, -7), hora);
};
export const todoMes = (hora) => (agora) => { const primeiro = `${mesDe(diaEm(agora))}-01`, h = noDia(primeiro, hora); return h <= agora ? h : noDia(`${mesDe(somarDias(primeiro, -1))}-01`, hora); };
