import { z } from "zod";
import { texto } from "../../utils/campos.js";

const NOTA = "Escolha de 1 a 5 estrelas para enviar.";
const BAIXA = 3, MOTIVO_MIN = 5, TEXTO_MAX = 300;
export const avaliar = { body: z.strictObject({ nota: z.number(NOTA).int(NOTA).min(1, NOTA).max(5, NOTA), notaTexto: texto(TEXTO_MAX).default("") })
  .refine((v) => v.nota > BAIXA || v.notaTexto.length >= MOTIVO_MIN, { path: ["notaTexto"], message: `Com ${BAIXA} estrelas ou menos, conte o motivo.` }) };
