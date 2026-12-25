import { z } from "zod";
import { EMAILS } from "../../config/conteudo/emails.js";

const params = z.object({ modelo: z.enum(Object.keys(EMAILS), "Este e-mail não existe.") });
/** O tamanho e os {dados} são conferidos em conteudos-conferir.service.js, como ao salvar. */
const textos = z.record(z.string(), z.unknown()).optional();
export const previa = { params, body: z.strictObject({ textos }) };
export const testar = { params, body: z.strictObject({ textos, exemplo: z.number().int().min(0).max(50).default(0) }) };
