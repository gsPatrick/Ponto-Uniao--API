import { z } from "zod";
import { tetoDe } from "../../config/conteudo/listas.js";
import { daLista, id, senhaAtual, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido.");
const ano = z.coerce.number().int().min(2020).max(2100);
const filtros = { mes: mes.optional(), ano: ano.optional(), busca: texto(60).default(""), tipo: z.enum(["tudo", "repasse", "antes"]).default("tudo") };
const periodo = z.enum(["mes", "anterior", "tudo"]).default("mes");
export const porId = { params: z.object({ id }) };
export const extrato = { query: z.object({ ...filtros, ...partes() }) };
export const extratoPdf = { query: z.object(filtros) };
export const extratoCsv = { query: z.object({ ...filtros, id: id.optional() }) };
export const analise = { query: z.object({ periodo }) };
export const informe = { query: z.object({ ano: ano.optional() }) };

const missoes = z.array(id).min(1, "Escolha pelo menos uma missão.").max(200);
export const previa = { query: z.object({ missoes: z.string().max(8000).transform((v) => v.split(",").filter(Boolean)).pipe(missoes).optional() }) };
/** visto: a taxa e o prazo que a pessoa leu na prévia. */
export const antecipar = { body: z.strictObject({ missoes, visto: z.strictObject({ fee: z.number().min(0), ate: z.string().max(20) }).optional() }) };
export const contestacoes = { query: z.object(partes()) };
export const contestar = { body: z.strictObject({ mission: id, pix: id.optional(), motivo: daLista("Escolha a missão e o motivo."), texto: texto(tetoDe("contestacaoDoGanho")).default("") }) };
export const contestarRetido = { ...porId, body: z.strictObject({ text: texto(tetoDe("contestacaoDoGanho")).min(10, "Escreva pelo menos 10 letras.") }) };

const VALOR = "Escreva um valor, como 8,50.", DIA = "Escolha hoje ou um dia que já passou.";
const gasto = {
  tipo: daLista("Escolha com o que foi o gasto."), valor: z.number(VALOR).min(0.01, VALOR).lt(100000, VALOR),
  data: z.iso.date(DIA).refine((d) => d >= "2000-01-01" && d <= diaEm(agora()), DIA), nota: texto(40),
};
export const gastos = { query: z.object({ periodo, ...partes(20, 200) }) };
export const anotar = { body: z.strictObject({ ...gasto, nota: gasto.nota.default("") }) };
export const mudarGasto = { ...porId, body: z.strictObject(gasto).partial().refine((v) => Object.keys(v).length, "Diga o que mudar.") };
export const chave = { body: z.strictObject({ tipo: z.enum(["cpf", "celular", "email", "aleatoria"]).optional(), chave: z.string("Escreva a chave completa.").trim().min(5, "Escreva a chave completa.").max(80, "Escreva a chave completa."), senha: senhaAtual }) };
