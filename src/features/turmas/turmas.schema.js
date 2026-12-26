import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { MARCAS } from "./turmas.constants.js";

const params = z.object({ id });
const frase = (max, falta) => texto(max).min(1, falta);
export const porTurma = { params };
/* Para as rotas da equipe. `date` vazio só passa na turma antiga, que ainda não tem dia. */
const dados = z.strictObject({
  name: frase(60, "Dê um nome para a turma."), text: texto(300).default(""), curso: texto(40).default(""), place: frase(200, "Diga onde é."), how: texto(300).default(""),
  date: z.union([z.literal(""), z.iso.date("Data inválida.")]), start: z.number("Escolha o horário.").min(0).max(23.99).nullable(), hours: z.number("Diga quanto tempo dura.").min(0.5, "A turma dura pelo menos meia hora.").max(12, "A turma dura até 12 horas.").nullable(),
  seats: z.number("Diga quantos lugares.").int("Use um número inteiro.").min(1, "Deixe pelo menos um lugar.").max(500, "Use até 500 lugares.").optional(),
}).refine((d) => !d.date || (d.start !== null && d.hours !== null), "Diga o horário e quanto tempo dura.");
export const listarTurmas = { query: z.object({ situacao: z.enum(["proximas", "passadas", "canceladas"]).default("proximas"), busca: texto(80).default(""), ...partes() }) };
export const criarTurma = { body: dados };
export const editarTurma = { params, body: dados };
export const cancelarTurma = { params, body: z.strictObject({ motivo: texto(300).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.") }) };
export const marcarTurma = { params, body: z.union([
  z.strictObject({ contas: z.array(id).min(1, "Escolha pelo menos uma pessoa.").max(500), marca: z.enum(MARCAS).nullable() }).transform(({ contas, marca }) => ({ marcas: [...new Set(contas)].map((conta) => ({ conta, marca })) })),
  z.strictObject({ marcas: z.array(z.strictObject({ conta: id, marca: z.enum(MARCAS).nullable() })).min(1).max(500).refine((l) => new Set(l.map((m) => m.conta)).size === l.length) }),
], "Escolha as pessoas e a marca de cada uma, sem repetir ninguém.") };
