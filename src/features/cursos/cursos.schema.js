import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
export const porCurso = { params: z.object({ id: z.string().max(40) }) };
export const carteira = { body: z.strictObject({ arquivo: id, funcoes: z.array(texto(40).min(1), "Escolha a função.").min(1, "Escolha pelo menos uma função.").max(60).transform((v) => [...new Set(v)]) }) };
