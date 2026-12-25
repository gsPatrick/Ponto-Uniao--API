import { z } from "zod";
import { listarTurmas as todas } from "../turmas/turmas.schema.js";

/** `marcar`: terminou e ainda falta dizer quem veio. */
export const listarTurmas = { query: todas.query.extend({ situacao: z.enum(["proximas", "marcar", "passadas", "canceladas"]).default("proximas") }) };
