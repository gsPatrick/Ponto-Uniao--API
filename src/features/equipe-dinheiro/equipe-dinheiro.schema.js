import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

const motivo = texto(400).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.");
const valor = z.number("Digite um valor em reais.").min(0.01, "Digite um valor em reais.").max(1e6);
export const porId = { params: z.object({ id }) };
export const repasses = { query: z.object({ situacao: z.enum(["falhou", "enviando", "pago"]).default("falhou"), ...partes() }) };
export const faturas = { query: z.object({ situacao: z.enum(["vencida", "aberta", "paga", "todas"]).default("vencida"), empresa: id.optional(), ...partes() }) };
export const notaFiscal = { ...porId, body: z.strictObject({ numero: texto(60).min(1, "Digite o número da nota.") }) };
export const ganhos = { query: z.object({ conta: id, ...partes() }) };
export const retidos = { query: z.object({ situacao: z.enum(["abertos", "analise", "contestado", "liberado", "descontado", "todos"]).default("abertos"), ...partes() }) };
export const reter = { ...porId, body: z.strictObject({ motivo }) };
export const descontar = { ...porId, body: z.strictObject({ desconto: valor, motivo }) };
export const contestacoes = { query: z.object({ tipo: z.enum(["ganho", "fatura"]).default("ganho"), situacao: z.enum(["analise", "aceita", "negada", "retirada"]).default("analise"), ...partes() }) };
export const decidir = { ...porId, body: z.discriminatedUnion("decisao", [
  z.strictObject({ decisao: z.literal("aceitar"), resposta: motivo, credito: valor }), z.strictObject({ decisao: z.literal("negar"), resposta: motivo }),
]) };
export const bloqueio = { ...porId, body: z.discriminatedUnion("bloquear", [z.strictObject({ bloquear: z.literal(true), motivo }), z.strictObject({ bloquear: z.literal(false), motivo: texto(400).default("") })]) };
export const problemas = { query: z.object(partes()) };
