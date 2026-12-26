import { z } from "zod";
import { funcaoId, id, outDay, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { DECISOES } from "./decididos.service.js";

export const listar = { query: z.object({ limite: z.coerce.number().int().min(1).max(100).default(20), cursor: z.string().max(200).optional() }) };
const dia = z.iso.date("Data inválida.").optional();
export const todas = { query: z.object({ quando: z.enum(["proximas", "acontecendo", "encerradas", "canceladas", "todas", "hoje", "depois", "passadas"]).default("proximas"), conta: id.optional(), empresa: id.optional(), funcao: funcaoId.optional(), de: dia, ate: dia,
  comVaga: z.stringbool().default(false), semCheckin: z.stringbool().default(false), comFalta: z.stringbool().default(false), resumo: z.stringbool().default(false), busca: texto(80).default(""), ...partes(24) }) };
export const faltas = { query: z.object({ conta: id.optional(), empresa: id.optional(), busca: texto(80).default(""), ...partes() }) };
export const decididos = { query: z.object({ tipo: z.enum(Object.keys(DECISOES)).optional(), conta: id.optional(), empresa: id.optional(), de: dia, ate: dia, busca: texto(80).default(""), ...partes() }) };
export const porId = { params: z.object({ id }) };
const hora = z.string("Escolha o horário.").regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Escolha o horário.");
const motivo = texto(400).min(10, "Explique em pelo menos 10 letras. Os dois lados vão ler.");
/** pessoa e loja: vale o horário daquele lado. outro: nenhum dos dois, e a equipe informa. */
export const horas = { ...porId, body: z.discriminatedUnion("decisao", [
  z.strictObject({ decisao: z.literal("pessoa"), motivo }), z.strictObject({ decisao: z.literal("loja"), motivo }), z.strictObject({ decisao: z.literal("outro"), from: hora, to: hora, outDay, motivo }),
]) };
export const negada = { ...porId, body: z.strictObject({ decisao: z.enum(["certa", "falta"], "Escolha a decisão."), motivo }) };
export const justificativa = { ...porId, body: z.strictObject({ decisao: z.enum(["aceitar", "negar"], "Escolha a decisão."), motivo }) };
export const desfazerFalta = { ...porId, body: z.strictObject({ motivo }) };
/** `motivo` fica só na auditoria: a pessoa e a loja recebem um aviso neutro. */
export const cancelarReservas = { ...porId, body: z.strictObject({ reservas: z.array(id).min(1, "Escolha pelo menos uma missão.").max(100, "Cancele até 100 por vez."), motivo: texto(400).min(10, "Explique em pelo menos 10 letras. Só a equipe lê.") }) };
