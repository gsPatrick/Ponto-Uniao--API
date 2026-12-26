import { z } from "zod";
import { listarTurmas as todas } from "../turmas/turmas.schema.js";

/** `marcar`: terminou e ainda falta dizer quem veio. `encerradas`: as outras que passaram, com as canceladas. */
export const listarTurmas = { query: todas.query.extend({ situacao: z.enum(["proximas", "marcar", "passadas", "canceladas", "encerradas", "feitas", "todas"]).default("proximas"), pessoas: z.enum(["sim", "nao"]).default("nao").transform((v) => v === "sim") }) };
