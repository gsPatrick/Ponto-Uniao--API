import { z } from "zod";
import { daLista, id, texto } from "../../utils/campos.js";
import { tetoDe } from "../../config/conteudo/listas.js";
import { ESTRELAS, POR_PAGINA } from "./avaliacoes.constants.js";

export const porId = { params: z.object({ id }) };
/** Os motivos são do painel, uma lista para cada lado: quem confere é o service. */
export const contestar = { ...porId, body: z.strictObject({ motivo: daLista("Escolha um motivo."), texto: texto(tetoDe("contestacaoDaNota")).default("") }) };
const cursor = z.string().regex(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z_[0-9a-f-]{36}$/, "Página inválida.").refine((v) => !Number.isNaN(Date.parse(v.split("_")[0])), "Página inválida.");
export const lista = { estrelas: z.enum(ESTRELAS).default("todas"), limite: z.coerce.number().int().min(1).max(50).default(POR_PAGINA), cursor: cursor.optional() };
export const listar = { query: z.object(lista) };
export const listarDaEmpresa = { query: z.object({ ...lista, unidade: id.optional() }) };
