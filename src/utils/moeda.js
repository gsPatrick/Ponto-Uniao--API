const formato = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** 8000 → "R$ 80,00", como brl() do front. Só para dentro do aplicativo e e-mail: nunca na tela bloqueada. */
export const emReais = (centavos) => formato.format(Number(centavos) / 100);
