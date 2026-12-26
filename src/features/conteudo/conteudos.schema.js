import { z } from "zod";
import { NOMES_CONTEUDO } from "../../config/conteudo/campos.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { CHAVES } from "../equipe-apoio/equipe-apoio.constants.js";
import { MOTIVO_MAX, MOTIVO_MIN } from "../regras/regras.constants.js";

const params = z.object({ chave: z.enum(CHAVES, "Este conteúdo não pode ser trocado.") });
const numero = (erro) => z.number(erro).int(erro).min(1, erro).max(2_000_000_000, erro);
const base = numero("Diga de qual versão você partiu."), motivo = texto(MOTIVO_MAX).min(MOTIVO_MIN, "Conte o motivo da troca."), senha = z.string().min(1, "Digite a sua senha.").max(200).optional();
const valor = z.unknown().refine((v) => v !== undefined, "Mande o valor novo."), dia = z.iso.date("Dia inválido.");
export const porChave = { params, query: z.object({ versao: z.coerce.number("Versão inválida.").int().min(1).max(2_000_000_000).optional() }) };
/** O formato de cada chave é conferido em conteudos-conferir.service.js, igual para salvar, voltar e ver a prévia. */
export const trocar = { params, body: z.strictObject({ base, valor, motivo, senha }) };
export const previa = { params, body: z.strictObject({ base: base.optional(), valor }) };
export const voltar = { params, body: z.strictObject({ versao: numero("Escolha a versão."), base, motivo, senha }) };
export const inicial = { params, body: z.strictObject({ base, motivo, senha }) };
export const historico = { query: z.object({ chave: z.enum(Object.keys(NOMES_CONTEUDO), "Este conteúdo não existe.").optional(), quem: id.optional(), de: dia.optional(), ate: dia.optional(), valores: z.enum(["sim", "nao"]).default("nao").transform((v) => v === "sim"), ...partes(20, 100) }) };
