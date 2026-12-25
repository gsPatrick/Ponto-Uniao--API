import { env } from "../config/env.js";
import { proibido } from "../utils/app-error.js";

const LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);
/** Outro site não consegue gravar usando o cookie da pessoa. */
export function origem(req, res, next) {
  const de = req.get("origin");
  if (LEITURA.has(req.method) || !de || env.WEB_ORIGENS.includes(de)) return next();
  next(proibido("Este endereço não pode usar a API.", "origem"));
}
