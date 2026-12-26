import { z } from "zod";
import { tetoDe } from "../../config/conteudo/listas.js";
import { daLista, id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

const filtros = { situacao: z.enum(["todas", "abertas", "pagas"]).default("todas"), ano: z.string().regex(/^\d{4}$/, "Ano inválido.").optional() };
export const metodo = z.string("Escolha Pix ou boleto.").toLowerCase().pipe(z.enum(["pix", "boleto"], "Escolha Pix ou boleto."));
export const porId = { params: z.object({ id }) };
export const listar = { query: z.object({ ...filtros, itens: z.enum(["sim", "nao"]).default("nao").transform((v) => v === "sim"), ...partes(24, 60) }) };
export const csv = { query: z.object({ ...filtros, id: id.optional() }) };
const doMes = { mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido.").optional(), unidade: id.optional() };
export const gastosCsv = { query: z.object(doMes) };
export const gastos = { query: z.object({ ...doMes, ...partes(20, 100) }) };
export const cobrar = { ...porId, body: z.strictObject({ metodo }) };
export const contestacoes = { query: z.object({ bill: id.optional(), ...partes() }) };
export const contestar = { body: z.strictObject({ bill: id, item: z.uuid("Escolha a missão."), motivo: daLista("Escolha o motivo."), texto: texto(tetoDe("contestacaoDaFatura")).default("") }) };
