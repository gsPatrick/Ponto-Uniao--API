import { funcao } from "../../config/funcoes.js";

/** Iguais a SEALS, em lib/rules.js do front. O critério fica em requisitos.service.js. */
export const CONQUISTAS = {
  confianca: { nome: "Confiança", texto: "Nota 4,5 ou mais e 10 missões feitas" },
  pontual: { nome: "Pontual", texto: "95% de presença e 5 missões feitas" },
};
const CURSOS_LIVRES = { seguranca: "Segurança na loja", higiene: "Higiene de alimentos" };
export const nomeCurso = (id) => funcao(id)?.nome || CURSOS_LIVRES[id] || id;

export const MOTIVOS_ACERTO = ["esqueci", "codigo", "responsavel", "celular", "outro"];
export const MOTIVOS_NEGADA = ["cheio", "cadastro", "funcao", "roupa", "outro"];
/** Depois do fim, ainda dá para fazer o check-out. Igual a GRACE, em lib/worker.js. */
export const SAIDA_DEPOIS_MIN = 30;
export const NOTA_QUE_PEDE_MOTIVO = 3;
export const RESERVAS_POR_MINUTO = 30; // [EX]
export const CODIGO_LOJA_ESPERA_SEG = 15 * 60; // [EX]
/** Ainda ocupam o horário da pessoa. */
export const OCUPAM_HORARIO = ["reservada", "confirmada", "presente"];
