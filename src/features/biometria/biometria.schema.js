import { z } from "zod";
import { id, senhaAtual, texto } from "../../utils/campos.js";

const b64 = (max) => z.string().max(max).regex(/^[\w-]+$/, "Resposta inválida do aparelho.");
// O navegador manda campos a mais, que mudam com a versão: ficam de fora sem dar erro.
const comum = { id: b64(1400), rawId: b64(1400), type: z.literal("public-key"), clientExtensionResults: z.object({}).default({}), authenticatorAttachment: z.enum(["platform", "cross-platform"]).optional().catch(undefined) };
const criada = z.object({ ...comum, response: z.object({ clientDataJSON: b64(4000), attestationObject: b64(20000), transports: z.array(z.string().max(20)).max(10).optional() }) });
const usada = z.object({ ...comum, response: z.object({ clientDataJSON: b64(4000), authenticatorData: b64(4000), signature: b64(4000), userHandle: b64(200).nullish().transform((v) => v ?? undefined) }) });
const senha = senhaAtual.optional();

export const pedirNova = { body: z.strictObject({ senha, nome: texto(80).optional() }) };
export const guardarNova = { body: z.strictObject({ desafio: id, resposta: criada }) };
export const remover = { params: z.strictObject({ id }), body: z.strictObject({ senha }).default({}) };
export const entrar = { body: z.strictObject({ desafio: id, resposta: usada, tipo: z.enum(["autonomo", "empresa", "equipe"]).optional() }) };
export const confirmar = { body: z.strictObject({ desafio: id, resposta: usada }) };
