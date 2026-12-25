/** Termos, dúvidas e regras em texto são os mesmos na API e no front: a pessoa não pode aceitar um texto e ler outro. */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const FRONT = new URL("../../../Ponto-Uniao--FRONT/lib/regras-texto/", import.meta.url), AQUI = new URL("../../src/config/regras-texto/", import.meta.url);
const semFront = { skip: !existsSync(FRONT) && "o front não está ao lado da API" };
const arquivos = (pasta) => readdirSync(pasta, { recursive: true }).filter((f) => f.endsWith(".js")).toSorted();
const ler = async (pasta) => (await import(new URL("textos/meta.js", pasta))).VERSAO;

test("a versão dos termos é a mesma na API e no front", semFront, async () => assert.equal(await ler(AQUI), await ler(FRONT)));
test("cada texto é igual, letra por letra, na API e no front", semFront, () => {
  assert.deepEqual(arquivos(AQUI), arquivos(FRONT));
  for (const f of arquivos(AQUI)) assert.equal(readFileSync(new URL(f, AQUI), "utf8"), readFileSync(new URL(f, FRONT), "utf8"), f);
});
/** 25/12/2026: o texto lia ABSENCE_UNDO e a regra se chama UNDO_ABSENCE. O prazo sumia da frase sem erro nenhum. */
test("toda regra que o texto lê existe no front com o mesmo nome", semFront, () => {
  const regras = readFileSync(new URL("../rules.js", FRONT), "utf8"), criadas = new Set(["SCORE", "ROLES", "FEE_EXAMPLE", "FEE_NAME", "EXCEPTIONS"]); // montadas pela tela
  const lidas = new Set(arquivos(AQUI).flatMap((f) => { const t = readFileSync(new URL(f, AQUI), "utf8"); return [...t.matchAll(/\br\.([A-Z][A-Z_]+)/g), ...t.matchAll(/^ {2}([A-Z][A-Z_]+): \[/gm)].map((m) => m[1]); }));
  assert.ok(lidas.has("UNDO_ABSENCE") && lidas.size > 25);
  assert.deepEqual([...lidas].filter((n) => !criadas.has(n) && !new RegExp(`\\b${n}\\b`).test(regras)), []);
});
