import { z } from "zod";
import { ADICIONAIS, HORAS_MAX, HORAS_MIN, NOTAS_MINIMAS, OFERECE, VAGAS_MAX } from "../../config/regras.js";
import { ativas } from "../../config/funcoes.js";
import { funcaoId, id, texto } from "../../utils/campos.js";
import { CONQUISTAS, NOTA_BAIXA, NOTAS_LETRAS } from "./empresa-missoes.constants.js";

// Os limites chegam como função: a equipe pode trocar as regras com a API no ar.
const meia = (min, max, erro) => z.number({ error: erro }).refine((v) => v >= min() && v <= max(), { error: erro }).multipleOf(0.5, "Use de meia em meia hora.");
const daLista = (valores, erro) => z.number(erro).refine((v) => valores().includes(v), erro);
const umaVez = (item, max) => z.array(item).max(max).transform((v) => [...new Set(v)]);
const conquista = z.enum(["", ...Object.keys(CONQUISTAS)]);
const notaMinima = daLista(() => NOTAS_MINIMAS, "Escolha uma nota mínima da lista.");
const vagas = z.number("Diga quantas pessoas.").int().min(1, "Pelo menos uma pessoa.").refine((v) => v <= VAGAS_MAX, { error: () => `Até ${VAGAS_MAX} pessoas por missão.` });
const dia = z.iso.date("Este dia não existe.");

/** O que se repete de uma missão para outra. Serve também aos modelos. */
export const forma = {
  roleId: funcaoId.refine((v) => ativas().some((f) => f.id === v), "Esta função não recebe missões novas."), start: meia(() => 0, () => 23.5, () => "Escolha a hora de começar."),
  hours: meia(() => HORAS_MIN, () => HORAS_MAX, () => `A missão vai de ${HORAS_MIN} a ${HORAS_MAX} horas.`), seats: vagas,
  perks: umaVez(z.enum(OFERECE), OFERECE.length).default([]), bonus: daLista(() => ADICIONAIS, "Escolha um adicional da lista.").default(0),
};
export const exigencias = { rating: notaMinima.default(0), trainings: umaVez(z.string().regex(/^[a-z0-9-]{1,40}$/, "Escolha um curso da lista."), 62).default([]), seal: conquista.default("") };
// Valor, autor, endereço e código não entram: o que a tela mandar a mais é ignorado, e o servidor usa os dele.
const missao = z.object({ ...forma, unit: z.uuid("Escolha a unidade."), notes: texto(NOTAS_LETRAS).default(""), needs: z.object(exigencias).nullish().transform((v) => v ?? null) });
const dias = z.array(dia).max(100, "São dias demais de uma vez.").refine((v) => new Set(v).size === v.length, "Há um dia repetido.");
// `total` e `ruleVersion` são só o que a tela mostrou: servem para não cobrar um valor que a pessoa não viu.
export const publicar = { body: missao.extend({ days: dias.min(1, "Escolha pelo menos um dia."), total: z.number().min(0).optional(), ruleVersion: z.number().int().min(1).max(2e9).optional() }) };
export const previa = { body: missao.extend({ days: dias.default([]) }) };

const params = z.object({ id });
export const porId = { params };
const filtros = { unidade: id.optional(), funcao: funcaoId.optional(), dia: dia.optional(), mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido.").optional(), busca: texto(80).default("") };
export const listar = { query: z.object({
  ...filtros, aba: z.enum(["proximas", "conferir", "encerradas"]).default("proximas"), comVaga: z.stringbool().default(false),
  limite: z.coerce.number().int().min(1).max(100).default(24), cursor: z.string().max(200).optional(), pagina: z.coerce.number().int().min(1).max(10000).optional(),
}) };
export const diasComMissao = { query: z.object({ unidade: id.optional() }) };
export const baixar = { query: z.object(filtros) };
// O limite de lugares e o de hora extra são os da missão, e o service confere: a regra de hoje não vale para ela.
export const editar = { params, body: z.strictObject({ seats: z.number("Diga quantas pessoas.").int().min(1, "Pelo menos uma pessoa.").max(200).optional(), notes: texto(NOTAS_LETRAS).optional() }).refine((b) => b.seats !== undefined || b.notes !== undefined, "Não há nada para mudar.") };

const hora = z.string("Escolha o horário.").regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Escolha o horário.");
export const porPessoa = { params: z.object({ id, pessoa: id }) };
export const confirmarVarias = { params, body: z.strictObject({ pessoas: umaVez(id, 200).refine((v) => v.length > 0, "Escolha pelo menos uma pessoa.") }) };
export const informar = { ...porPessoa, body: z.strictObject({ from: hora, to: hora }) };
export const propor = { ...porPessoa, body: z.strictObject({ from: hora.optional(), to: hora, text: texto(300).default("") }) };
export const extra = { ...porPessoa, body: z.strictObject({ hours: meia(() => 0.5, () => 24, () => "Peça pelo menos meia hora.") }) };
export const responder = { ...porPessoa, body: z.strictObject({ ok: z.boolean() }) };
export const avaliar = { ...porPessoa, body: z.strictObject({ stars: z.number("Escolha de 1 a 5 estrelas para enviar.").int().min(1, "Escolha de 1 a 5 estrelas para enviar.").max(5, "Escolha de 1 a 5 estrelas para enviar."), text: texto(300).default("") })
  .refine((b) => b.stars > NOTA_BAIXA || b.text.length >= 5, { message: `Com ${NOTA_BAIXA} estrelas ou menos, conte o motivo.`, path: ["text"] }) };
