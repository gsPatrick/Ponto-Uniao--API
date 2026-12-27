import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { chave } from "../ganhos/ganhos.schema.js";
import { listarAlertas as alertas } from "../alertas/alertas.schema.js";

export { decidirAlerta } from "../alertas/alertas.schema.js";
export const listarAlertas = { query: alertas.query.extend({ busca: texto(80).default("") }) };
export const listarVinculos = { query: z.object(partes()) };
export const mudarVinculo = { params: z.object({ id }), body: z.strictObject({ vinculo: z.enum(["socio", "procurador", "convidado"]), motivo: texto(400).min(10, "Conte como você soube, em pelo menos 10 letras.") }) };
export const listarExcluidas = { query: z.object({ busca: texto(80).default(""), contar: z.enum(["sim", "nao"]).default("nao"), ...partes() }) };
export const verRegistros = { body: z.strictObject({ conta: id, motivo: texto(400).min(10, "Diga por que precisa ver, em pelo menos 10 letras.") }) };
export const porPessoa = { params: z.object({ id }) };
export const trocarChave = { params: z.object({ id }), body: chave.body.extend({ chave: chave.body.shape.chave.optional(), identidade: texto(400).min(10, "Conte como você conferiu a identidade, em pelo menos 10 letras."), pedido: id.optional() }).refine((v) => v.chave || v.tipo === "cpf", { message: "Escreva a chave completa.", path: ["chave"] }) };
