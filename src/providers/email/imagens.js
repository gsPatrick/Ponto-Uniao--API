/** Em casa, as imagens estão em localhost, e o Gmail não chega lá. Só nesse caso elas vão dentro do e-mail. */
import { createHash } from "node:crypto";

const guardadas = new Map();
export async function embutirImagens(html, site) {
  if (!html || !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(site)) return { html, anexos: [] };
  const anexos = [];
  for (const endereco of new Set([...html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]).filter((u) => u.startsWith(site)))) {
    if (!guardadas.has(endereco)) {
      const r = await fetch(endereco, { signal: AbortSignal.timeout(20e3) }).catch(() => null);
      if (!r?.ok) continue;
      guardadas.set(endereco, { tipo: r.headers.get("content-type"), bytes: Buffer.from(await r.arrayBuffer()) });
    }
    const { tipo, bytes } = guardadas.get(endereco), cid = `${createHash("sha1").update(endereco).digest("hex").slice(0, 12)}@ponto`;
    anexos.push({ cid, content: bytes, contentType: tipo, filename: endereco.split("/").at(-1), contentDisposition: "inline" });
    html = html.replaceAll(`src="${endereco}"`, `src="cid:${cid}"`);
  }
  return { html, anexos };
}
