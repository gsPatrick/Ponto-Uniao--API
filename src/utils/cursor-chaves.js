/** Cursor de lista: guarda as chaves do último item, não a posição. Item novo no topo não repete nem pula ninguém. */
import { invalido } from "./app-error.js";

export const fazerCursor = (tipo, chaves) => Buffer.from(JSON.stringify([tipo, ...chaves])).toString("base64url");
/** `formato`: um teste para cada chave. Cursor mexido ou de outra ordem não serve. */
export function lerCursor(cursor, tipo, formato) {
  if (!cursor) return null;
  try {
    const [de, ...chaves] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (de === tipo && chaves.length === formato.length && formato.every((ok, i) => ok(chaves[i]))) return chaves;
  } catch { /* cai no erro abaixo */ }
  throw invalido("dado-invalido", "Esta página não existe mais. Volte ao começo da lista.", { campo: "cursor" });
}
export const ehNumero = (v) => Number.isFinite(v);
export const ehId = (v) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
