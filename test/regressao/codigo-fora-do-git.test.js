/**
 * 25/12/2026: o .gitignore dizia "armazenamento/", para a pasta dos arquivos enviados, e levou junto src/providers/armazenamento.
 * O ponto de volta foi salvo sem esse código, e a cópia dele não abria. Pasta só da raiz começa com "/".
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const raiz = fileURLToPath(new URL("../../", import.meta.url));
test("nenhuma pasta ignorada pelo Git tem o nome de uma pasta de código", () => {
  const soltas = readFileSync(`${raiz}.gitignore`, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !/^[#!/]/.test(l)).map((l) => l.replace(/\/$/, ""));
  const pastas = ["src", "test", "scripts", "migrations"].flatMap((p) => [p, ...readdirSync(`${raiz}${p}`, { recursive: true, withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `${d.parentPath}/${d.name}`)]);
  assert.deepEqual(pastas.filter((p) => soltas.includes(basename(p))), []);
});
