import { z } from "zod";
import { RECARGA_MAX, RECARGA_MIN } from "../../config/regras.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

const reais = (n) => `R$ ${n.toLocaleString("pt-BR")}`;
const movimentos = { unidade: id.optional(), tipo: z.enum(["recarga", "missao", "estorno", "devolucao", "ajuste"]).optional() };
const estornos = { origem: z.enum(["saldo", "fatura"]).optional(), unidade: id.optional(), motivo: texto(60).optional() };
export const ver = { query: z.object({ ...movimentos, ...partes(20, 200) }) };
export const csv = { query: z.object(movimentos) };
export const porId = { params: z.object({ id }) };
export const verEstornos = { query: z.object({ ...estornos, ...partes(20, 200) }) };
export const estornosCsv = { query: z.object(estornos) };
/** A tela só aceita reais inteiros. */
export const recarga = { body: z.strictObject({
  unit: id, method: z.string("A recarga é por Pix.").toLowerCase().pipe(z.literal("pix", "A recarga é por Pix.")).default("pix"),
  value: z.number("Digite um valor em reais.").int("Digite um valor em reais, sem centavos.").refine((v) => v >= RECARGA_MIN, { error: () => `O mínimo é ${reais(RECARGA_MIN)}.` }).refine((v) => v <= RECARGA_MAX, { error: () => `O máximo é ${reais(RECARGA_MAX)}.` }),
}) };
