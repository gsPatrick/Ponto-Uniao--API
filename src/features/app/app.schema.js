import { z } from "zod";
import { texto } from "../../utils/campos.js";

const NOTA = "Escolha de 1 a 5 estrelas para enviar.";
const BAIXA = 3, MOTIVO_MIN = 5, TEXTO_MAX = 300;
export const avaliar = { body: z.strictObject({ nota: z.number(NOTA).int(NOTA).min(1, NOTA).max(5, NOTA), notaTexto: texto(TEXTO_MAX).default("") })
  .refine((v) => v.nota > BAIXA || v.notaTexto.length >= MOTIVO_MIN, { path: ["notaTexto"], message: `Com ${BAIXA} estrelas ou menos, conte o motivo.` }) };

/** As telas que contam, por área: o primeiro pedaço do endereço. A lista é fechada para nenhum texto da pessoa entrar. */
export const TELAS = {
  autonomo: ["inicio", "missoes", "ganhos", "perfil", "documentos", "comunidade", "camiseta", "regras", "pausa", "configuracoes", "vida"],
  empresa: ["inicio", "missoes", "nova", "faturas", "conta", "documentos", "regras", "configuracoes"],
};
export const uso = { body: z.strictObject({ tela: z.enum([...new Set(Object.values(TELAS).flat())]), aparelho: z.enum(["celular", "tablet", "computador"]), instalado: z.boolean().default(false) }) };
export const verUso = { query: z.strictObject({ dias: z.coerce.number().int().min(1).max(366).default(30), area: z.enum(["autonomo", "empresa"]).optional() }) };
