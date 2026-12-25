import { funcao } from "../../config/funcoes.js";

/** Iguais a SEALS, em lib/rules.js do front. O critério fica em requisitos.service.js. */
export const CONQUISTAS = {
  confianca: { nome: "Confiança" },
  pontual: { nome: "Pontual" },
};
const CURSOS_LIVRES = { seguranca: "Segurança na loja", higiene: "Higiene de alimentos" };
export const nomeCurso = (id) => funcao(id)?.nome || CURSOS_LIVRES[id] || id;

/** Depois do fim, ainda dá para fazer o check-out. Igual a GRACE, em lib/worker.js. */
export const NOTA_QUE_PEDE_MOTIVO = 3;
export const RESERVAS_POR_MINUTO = 30; // [EX]
export const CODIGO_LOJA_ESPERA_SEG = 15 * 60; // [EX]
/** Ainda ocupam o horário da pessoa. */
export const OCUPAM_HORARIO = ["reservada", "confirmada", "presente"];
