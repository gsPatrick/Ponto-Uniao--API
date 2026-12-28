import { z } from "zod";
import { regra } from "../../config/regras.js";
import { tetoDe } from "../../config/conteudo/listas.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { NOME_MAX, ONDE_MAX, TEXTO_MIN } from "./suporte.constants.js";

export const relato = texto(tetoDe("mensagemDoSuporte")).min(TEXTO_MIN, `Escreva pelo menos ${TEXTO_MIN} letras.`);
/** Os ids devolvidos por POST /anexos, na ordem em que a pessoa escolheu. */
export const anexos = z.array(id).refine((l) => l.length <= regra.ANEXOS_POR_MENSAGEM, { error: () => `Envie até ${regra.ANEXOS_POR_MENSAGEM === 1 ? "1 anexo" : `${regra.ANEXOS_POR_MENSAGEM} anexos`} por mensagem.` }).refine((l) => new Set(l).size === l.length, "O mesmo anexo apareceu duas vezes.").default([]);
/** Texto, anexo ou os dois. */
export const mensagem = (max, vazia) => z.strictObject({ texto: texto(max).default(""), anexos }).refine((m) => m.texto || m.anexos.length, { error: vazia, path: ["texto"] });
const params = z.object({ id });
export const porId = { params };
export const listar = { query: z.object({ situacao: z.enum(["todos", "abertos", "encerrados"]).default("todos"), ...partes() }) };
export const criar = { body: z.strictObject({ tipo: z.enum(["suporte", "problema"]), assunto: z.string("Escolha um assunto da lista.").max(60), texto: relato, onde: texto(ONDE_MAX).default(""), anexos }) };
export const responder = { params, body: mensagem(tetoDe("mensagemDoSuporte"), "Escreva a mensagem ou anexe um arquivo.") };
export const prepararAnexo = { body: z.strictObject({ nome: z.string("Diga o nome do arquivo.").min(1, "Diga o nome do arquivo.").max(NOME_MAX, "O nome do arquivo é longo demais.") }) };
export const abrirAnexo = { params, query: z.object({ mini: z.enum(["sim"]).optional() }) };
export const mudar = { params, body: z.strictObject({ situacao: z.enum(["encerrado", "reaberto"]) }) };
