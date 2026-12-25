/** Marca de onde a próxima página começa. Quem chama não precisa entender o conteúdo. */
import { invalido } from "./app-error.js";

export const marcar = (partes) => Buffer.from(JSON.stringify(partes)).toString("base64url");
/** `conferir` recebe as partes e diz se servem. */
export function lerMarca(cursor, conferir) {
  if (!cursor) return null;
  try {
    const partes = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(partes) && conferir(partes)) return partes;
  } catch { /* cai no erro abaixo */ }
  throw invalido("dado-invalido", "Página inválida.", { campo: "cursor" });
}
