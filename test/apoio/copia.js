/**
 * Uma cópia parada do código, para a rodada não pegar arquivo salvo no meio. Leva a API e o site ao lado, como no projeto,
 * porque alguns testes comparam os dois. Leva só o que o Git guardaria: código ignorado por engano falta aqui, e a rodada reprova.
 * Segredos ficam de fora: só .env.test vai. A pasta é da rodada, e some com ela.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, symlinkSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const FICA = new Set([".git", ".next", "node_modules", "armazenamento", "previa-emails", "public", ".DS_Store"]);
const segredo = (f) => basename(f).startsWith(".env") && basename(f) !== ".env.test";
/** Os já guardados e os novos que não estão ignorados. O que foi apagado da pasta também não vai. */
const doGit = (de) => execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: de, encoding: "utf8", maxBuffer: 1e8 })
  .split("\0").filter((f) => f && !FICA.has(f.split("/")[0]) && !segredo(f) && existsSync(join(de, f)));
function copiar(de, para) {
  mkdirSync(para);
  if (existsSync(join(de, ".git"))) {
    for (const f of [...doGit(de), ...(existsSync(join(de, ".env.test")) ? [".env.test"] : [])]) { mkdirSync(dirname(join(para, f)), { recursive: true }); copyFileSync(join(de, f), join(para, f)); }
  } else { // uma cópia tirada de um ponto de volta não tem Git: já é só o que ele guardou
    console.log(`Sem Git em ${de}: a rodada usa a pasta inteira.`);
    cpSync(de, para, { recursive: true, filter: (f) => f === de || (!(dirname(f) === de && FICA.has(basename(f))) && !segredo(f)) });
  }
  symlinkSync(join(de, "node_modules"), join(para, "node_modules"));
}
export function congelar(raiz, pasta) {
  const destino = join(pasta, "copia"), api = raiz.replace(/\/$/, "");
  mkdirSync(destino);
  for (const de of [api, join(dirname(api), "Ponto-Uniao--FRONT")]) if (existsSync(de)) copiar(de, join(destino, basename(de)));
  return join(destino, basename(api));
}
