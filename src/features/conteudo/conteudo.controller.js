import { configAtual } from "./conteudo-atual.service.js";

/** Guarda, mas pergunta sempre: a troca do painel aparece na hora, e o 304 é barato. */
const GUARDAR = "public, no-cache";
/** Igual para todo mundo. O 304 é nosso: com If-None-Match, o fetch manda no-cache e o Express responderia tudo. */
export async function ver(req, res) {
  const config = await configAtual();
  const etag = `"${config.versao}"`;
  res.set({ ETag: etag, "Cache-Control": GUARDAR });
  if (req.get("If-None-Match")?.includes(etag)) return res.status(304).end();
  res.json(config);
}
