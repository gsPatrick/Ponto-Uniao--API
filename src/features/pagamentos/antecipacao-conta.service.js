/**
 * A conta da antecipação: taxa em porcentagem, arredondada em centavos uma vez, sobre o total escolhido.
 * As regras vêm de quem chama: as de agora, para um pedido novo. O pedido grava o resultado, e trocar a regra depois não mexe nele.
 */
import { somarUteis } from "../../utils/dia-util.js";
import { taxaDe } from "../../utils/taxa.js";
import { diaEm, instante } from "../../utils/tempo.js";

/** Até quando o Pix antecipado sai: o próximo dia útil, até a hora da regra. */
export const previstoPara = (pedidoEm, regras) => instante(somarUteis(diaEm(pedidoEm), regras.ANTECIPACAO_DIAS_UTEIS), regras.ANTECIPACAO_ATE_H * 60);
export function cotar(ganhos, regras, pedidoEm) {
  const total = ganhos.reduce((t, g) => t + g.centavos, 0), taxa = taxaDe(total, regras.TAXA_ANTECIPACAO_PCT);
  return { total, taxa, liquido: total - taxa, pct: regras.TAXA_ANTECIPACAO_PCT, previstoEm: previstoPara(pedidoEm, regras) };
}
