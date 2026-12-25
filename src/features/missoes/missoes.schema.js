import { z } from "zod";
import { ATRASOS } from "../../config/regras.js";
import { code, id, texto } from "../../utils/campos.js";
import { MOTIVOS_ACERTO, MOTIVOS_NEGADA, NOTA_QUE_PEDE_MOTIVO } from "./missoes.constants.js";

export const porId = { params: z.object({ id }) };
/** A versão das regras que a pessoa viu na tela. Sem ela, vale a de agora. */
export const reservar = { ...porId, body: z.strictObject({ ruleVersion: z.number().int().min(1).optional() }).optional() };
const hora = z.string("Confira os horários.").regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Confira os horários.");
const posicao = z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), precisao: z.number().min(0).max(1e6).optional() }).optional();

export const conferir = { ...porId, body: z.strictObject({ code, uso: z.enum(["entrada", "saida"]) }) };
export const entrada = { ...porId, body: z.union([
  z.strictObject({ code, posicao }),
  z.strictObject({ manual: z.literal(true), posicao }),
], "Digite os seis números.") };
export const saida = { ...porId, body: z.strictObject({ code, posicao }) };
// `kind`, `hours`, `on` e `stage` a tela manda, mas quem decide é o servidor.
const daTela = { kind: z.string().max(20).optional(), hours: z.number().optional(), on: z.string().max(10).optional(), stage: z.string().max(20).optional() };
export const horarios = { ...porId, body: z.strictObject({ from: hora, to: hora, reason: z.enum(MOTIVOS_ACERTO, "Escolha um motivo."), text: texto(400).default(""), ...daTela }) };
export const atraso = { ...porId, body: z.strictObject({ minutes: z.literal(ATRASOS, "Escolha um tempo.") }) };
export const negada = { ...porId, body: z.strictObject({ reason: z.enum(MOTIVOS_NEGADA, "Escolha um motivo."), text: texto(400).default("") }) };
export const extra = { ...porId, body: z.strictObject({ ok: z.boolean("Diga se você fica.") }) };
export const avaliacao = { ...porId, body: z.strictObject({ stars: z.number("Escolha de 1 a 5 estrelas para enviar.").int().min(0).max(5), text: texto(300).default("") })
  .refine((v) => !v.stars || v.stars > NOTA_QUE_PEDE_MOTIVO || v.text.length >= 5, { path: ["text"], message: "Com 3 estrelas ou menos, conte o motivo." }) };
