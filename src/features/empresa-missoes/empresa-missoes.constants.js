import { funcao } from "../../config/funcoes.js";

/** Um curso por função e dois que valem para todas. */
const CURSOS_LIVRES = { seguranca: "Segurança na loja", higiene: "Higiene de alimentos" };
export const nomeCurso = (id) => funcao(id)?.nome ?? CURSOS_LIVRES[id];
export const CONQUISTAS = { confianca: "Confiança", pontual: "Pontual" };
export const NOME_OFERECE = { refeicao: "Refeição", lanche: "Lanche", transporte: "Ajuda de transporte", estacionamento: "Estacionamento", armario: "Armário", uniforme: "Uniforme emprestado" };
export const NOTAS_LETRAS = 600; // o recado leva junto como chegar e quem procurar
export const SAIDA_ESPERA_MIN = 30; // [EX] depois do fim, ainda dá para fazer o check-out
export const NOTA_BAIXA = 3; // desta nota para baixo, conta o motivo
export const [BASE_DIAS_ANTES, BASE_DIAS_DEPOIS] = [60, 14];
