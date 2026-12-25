import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { ONDE_MAX, TEXTO_MAX, TEXTO_MIN } from "./suporte.constants.js";

export const relato = texto(TEXTO_MAX).min(TEXTO_MIN, `Escreva pelo menos ${TEXTO_MIN} letras.`);
const params = z.object({ id });
export const porId = { params };
export const listar = { query: z.object({ situacao: z.enum(["todos", "abertos", "encerrados"]).default("todos"), ...partes() }) };
export const criar = { body: z.strictObject({ tipo: z.enum(["suporte", "problema"]), assunto: z.string("Escolha um assunto da lista.").max(60), texto: relato, onde: texto(ONDE_MAX).default("") }) };
export const responder = { params, body: z.strictObject({ texto: texto(TEXTO_MAX).min(1, "Escreva a mensagem.") }) };
export const mudar = { params, body: z.strictObject({ situacao: z.enum(["encerrado", "reaberto"]) }) };
