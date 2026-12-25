import { z } from "zod";
import { EXEMPLOS } from "./avisos.constants.js";

const endpoint = z.url({ protocol: /^https$/, error: "Este aparelho não pode receber avisos." }).max(1023);
const base64url = (max) => z.string().min(1).max(max).regex(/^[\w-]+=*$/, "Este aparelho não pode receber avisos.");
export const listar = { query: z.object({ limite: z.coerce.number().int().min(1).max(100).default(30), cursor: z.string().max(120).optional() }) };
export const lidos = { body: z.strictObject({ ids: z.array(z.string().min(1).max(120)).max(1000) }) };
/** `expirationTime` vem junto quando o navegador manda a inscrição inteira. */
export const aparelho = { body: z.strictObject({ endpoint, keys: z.strictObject({ p256dh: base64url(100), auth: base64url(40) }), expirationTime: z.number().nullish() }) };
export const semAparelho = { body: z.strictObject({ endpoint: endpoint.optional() }) };
export const teste = { body: z.strictObject({ kind: z.enum([...new Set(Object.values(EXEMPLOS).flatMap(Object.keys))]), endpoint: endpoint.optional() }) };
