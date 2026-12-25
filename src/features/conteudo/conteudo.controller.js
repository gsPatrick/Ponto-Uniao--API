import { configAtual } from "./conteudo-atual.service.js";

const GUARDAR = "public, max-age=300, stale-while-revalidate=86400";
/** Igual para todo mundo: o navegador guarda e pergunta só se mudou. O 304 é nosso: com If-None-Match, o fetch manda no-cache e o Express responderia tudo. */
export async function ver(req, res) {
  const config = await configAtual();
  const etag = `"${config.versao}"`;
  res.set({ ETag: etag, "Cache-Control": GUARDAR });
  if (req.get("If-None-Match")?.includes(etag)) return res.status(304).end();
  res.json(config);
}
