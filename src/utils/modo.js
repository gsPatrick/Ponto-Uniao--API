import { FATURA_LIGADA } from "../config/regras.js";

/**
 * Como a empresa paga as missões que publicar AGORA. Quem grava passa os valores lidos na transação (`regrasAgora`); sem eles, vale a regra atual, só para mostrar.
 * Missão que já existe não pergunta aqui: ela guarda `pagaAntes`, o modo em que nasceu.
 */
export const modoDe = (empresa, valores) => ((valores?.FATURA_LIGADA ?? FATURA_LIGADA) ? empresa.modo : "saldo");
export const pagaAntes = (empresa, valores) => modoDe(empresa, valores) === "saldo";
