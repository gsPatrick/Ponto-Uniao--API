/**
 * Uma cópia parada do código, para a rodada não pegar arquivo salvo no meio. Leva a API e o site ao lado, como no projeto,
 * porque alguns testes comparam os dois. Segredos ficam de fora: só .env.test vai. A pasta é da rodada, e some com ela.
 */
import { cpSync, existsSync, mkdirSync, symlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const FICA = new Set([".git", ".next", "node_modules", "armazenamento", "previa-emails", "public", ".DS_Store"]);
const vai = (origem) => (de) => de === origem || (!(dirname(de) === origem && FICA.has(basename(de))) && (!basename(de).startsWith(".env") || basename(de) === ".env.test"));
export function congelar(raiz, pasta) {
  const destino = join(pasta, "copia"), api = raiz.replace(/\/$/, "");
  mkdirSync(destino);
  for (const de of [api, join(dirname(api), "Ponto-Uniao--FRONT")]) {
    if (!existsSync(de)) continue;
    const para = join(destino, basename(de));
    cpSync(de, para, { recursive: true, filter: vai(de) });
    symlinkSync(join(de, "node_modules"), join(para, "node_modules"));
  }
  return join(destino, basename(api));
}
