import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { ESTRELAS, MOTIVOS_AUTONOMO, MOTIVOS_EMPRESA, POR_PAGINA, TEXTO_MAX } from "./avaliacoes.constants.js";

export const porId = { params: z.object({ id }) };
/** Cada lado tem os próprios motivos. */
export const contestar = (req) => ({ ...porId, body: z.strictObject({ motivo: z.enum(req.conta.tipo === "gestor" ? MOTIVOS_EMPRESA : MOTIVOS_AUTONOMO, "Escolha um motivo."), texto: texto(TEXTO_MAX).default("") }) });
const cursor = z.string().regex(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z_[0-9a-f-]{36}$/, "Página inválida.").refine((v) => !Number.isNaN(Date.parse(v.split("_")[0])), "Página inválida.");
export const lista = { estrelas: z.enum(ESTRELAS).default("todas"), limite: z.coerce.number().int().min(1).max(50).default(POR_PAGINA), cursor: cursor.optional() };
export const listar = { query: z.object(lista) };
export const listarDaEmpresa = { query: z.object({ ...lista, unidade: id.optional() }) };
