import { z } from "zod";
import { id, versaoLegal } from "../../utils/campos.js";
export const aceitar = { body: z.strictObject({ versao: versaoLegal }) };
export const porId = { params: z.object({ id }) };
export const aceitoPdf = { ...porId, query: z.object({ texto: z.enum(["termos", "privacidade", "conta-propria"], "Escolha o texto.") }) };
