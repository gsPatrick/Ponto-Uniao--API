import { z } from "zod";
import { tetoDe } from "../../config/conteudo/listas.js";
import { regra } from "../../config/regras.js";
import { code, daLista, id, outDay, texto } from "../../utils/campos.js";
import { NOTA_QUE_PEDE_MOTIVO } from "./missoes.constants.js";

export const porId = { params: z.object({ id }) };
/** A versão das regras que a pessoa viu na tela. Sem ela, vale a de agora. */
export const reservar = { ...porId, body: z.strictObject({ ruleVersion: z.number().int().min(1).optional() }).optional() };
const hora = z.string("Confira os horários.").regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Confira os horários.");
const lugar = z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), precisao: z.number().min(0).max(1e6).optional() }), posicao = lugar.optional();
export const onde = { ...porId, body: lugar };

export const conferir = { ...porId, body: z.strictObject({ code, uso: z.enum(["entrada", "saida"]) }) };
export const entrada = { ...porId, body: z.union([
  z.strictObject({ code, posicao }),
  z.strictObject({ manual: z.literal(true), posicao }),
], "Digite os seis números.") };
export const saida = { ...porId, body: z.strictObject({ code, posicao }) };
// `kind`, `hours`, `on` e `stage` a tela manda, mas quem decide é o servidor.
const daTela = { kind: z.string().max(20).optional(), hours: z.number().optional(), on: z.string().max(10).optional(), stage: z.string().max(20).optional() };
export const horarios = { ...porId, body: z.strictObject({ from: hora, to: hora, outDay, reason: daLista("Escolha um motivo."), text: texto(tetoDe("acertoDeHoras")).default(""), ...daTela }) };
export const atraso = { ...porId, body: z.strictObject({ minutes: z.number("Escolha um tempo.").refine((v) => regra.ATRASOS.includes(v), "Escolha um tempo.") }) };
export const negada = { ...porId, body: z.strictObject({ reason: daLista("Escolha um motivo."), text: texto(tetoDe("entradaNegada")).default("") }) };
export const extra = { ...porId, body: z.strictObject({ ok: z.boolean("Diga se você fica.") }) };
export const avaliacao = { ...porId, body: z.strictObject({ stars: z.number("Escolha de 1 a 5 estrelas para enviar.").int().min(0).max(5), text: texto(300).default("") })
  .refine((v) => !v.stars || v.stars > NOTA_QUE_PEDE_MOTIVO || v.text.length >= 5, { path: ["text"], message: "Com 3 estrelas ou menos, conte o motivo." }) };
