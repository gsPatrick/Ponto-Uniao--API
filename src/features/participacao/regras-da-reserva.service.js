/** As regras que a tela do autônomo mostra, em horas, com os nomes de lib/rules.js do front. A taxa da empresa não entra aqui. */
/** Da missão: gravadas na publicação. */
export const regrasDaMissao = (r) => ({ CHECKIN_FROM: r.ENTRADA_ANTES_MIN / 60, CHECKOUT_UNTIL: r.SAIDA_ATE_MIN / 60, TOLERANCE: r.TOLERANCIA_MIN / 60, EXTRA_MAX: r.EXTRA_MAX_H });
/** Da reserva: gravadas na hora em que a pessoa reservou. */
export const regrasDaReserva = (r) => ({
  CONFIRM_FROM: r.CONFIRMA_DE_H, CONFIRM_UNTIL: r.CONFIRMA_ATE_H, CANCEL_UNTIL: r.CANCELA_ATE_H,
  PAUSE_DAYS: r.SUSPENSAO_DIAS, PAUSE_UNCONFIRMED: r.SUSPENSAO_SEM_CONFIRMAR_H, ABSENCE_WINDOW: r.FALTAS_JANELA_DIAS,
  SHIRT_REQUIRED: r.CAMISETA_LIGADA && r.CAMISETA_OBRIGATORIA,
});
