/** Como a equipe filtra e ordena os saldos. `baixo` é o da regra SALDO_BAIXO, o mesmo de /dinheiro/saldos-baixos. */
export const NA_SITUACAO = { todas: "", comSaldo: "AND saldo > 0", devendo: "AND devendo > 0", zerado: "AND saldo = 0", baixo: "AND baixo" };
export const ORDENS = { nome: "empresa, nome, id", menor: "saldo, empresa, nome, id", maior: "saldo DESC, empresa, nome, id" };
