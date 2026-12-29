import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
export const porCurso = { params: z.object({ id: z.string().max(40) }) };
export const carteira = { body: z.strictObject({ arquivo: id, funcoes: z.array(texto(40).min(1), "Escolha a função.").min(1, "Escolha pelo menos uma função.").max(60).transform((v) => [...new Set(v)]) }) };
export const porAula = { params: z.object({ id: z.string().max(40), aula: z.string().max(40) }) };
export const porArquivo = { params: z.object({ id }) };
export const parte = { params: z.object({ id, n: z.coerce.number().int().min(0).max(9999) }) };
export const video = { body: z.strictObject({ tamanho: z.number("O arquivo está vazio.").int().min(1, "O arquivo está vazio.").max(2 ** 31 - 1, "O vídeo é grande demais.") }) };
