import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

export const listar = { query: z.object({ tipo: z.enum(["favoritos", "vieram", "bloqueados"]).default("favoritos"), unidade: id.optional(), busca: texto(80).default(""), ...partes(24) }) };
export const porId = { params: z.object({ id }) };
