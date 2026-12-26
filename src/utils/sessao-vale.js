/** Até quando uma sessão vale. A da equipe é mais curta: SESSAO_EQUIPE_H sem uso, e nunca passa de SESSAO_EQUIPE_MAX_DIAS desde a entrada. */
import { regra, SESSAO_DIAS, SESSAO_EQUIPE_MAX_DIAS } from "../config/regras.js";
import { daqui } from "./relogio.js";

/** O último uso precisa ser depois disto. */
export const usadaDesde = (tipo) => daqui(tipo === "equipe" ? { minutos: -regra.SESSAO_EQUIPE_H * 60 } : { dias: -SESSAO_DIAS });
/** Sem `sessao.tipo` é de antes da coluna: serve para as outras áreas, nunca para a equipe. */
export function sessaoVale(sessao, tipo) {
  if (sessao.tipo ? sessao.tipo !== tipo : tipo === "equipe") return false;
  return sessao.ultimoAcesso > usadaDesde(tipo) && (tipo !== "equipe" || sessao.criadoEm > daqui({ dias: -SESSAO_EQUIPE_MAX_DIAS }));
}
export const diasDoCookie = (tipo) => (tipo === "equipe" ? SESSAO_EQUIPE_MAX_DIAS : SESSAO_DIAS);
