/** O padrão dos testes, cobrado por teste: Maturacao/15-padrao-de-testes.md. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { acharTestes } from "../apoio/partes.js";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const lidos = acharTestes(RAIZ).map((f) => [relative(RAIZ, f), readFileSync(f, "utf8").split("\n")]);
const achar = (regra, so = () => true) => lidos.filter(([f]) => so(f)).flatMap(([f, ls]) => ls.flatMap((l, i) => (regra(l, ls[i - 1] ?? "") ? [`${f}:${i + 1}`] : [])));

test("nenhum teste isolado, pulado ou pendente", () => {
  assert.deepEqual(achar((l) => /^\s*(test|it|describe)\.(only|skip|todo)\(/.test(l) || /^\s*(test|it)\(.*\{ *(only|skip|todo): *true/.test(l)), []);
});
test("todo teste mora em uma pasta do padrão, e nenhum fica solto em test/", () => {
  const PASTAS = ["unidade", "integracao", "contrato", "regressao", "seguranca", "concorrencia"];
  assert.deepEqual(lidos.map(([f]) => f).filter((f) => { const [, pasta, ...resto] = f.split("/"); return !resto.length || !PASTAS.includes(pasta); }), []);
});
// Contar à mão deixa a releitura das regras, a cada cinco segundos, entrar na conta.
test("só contarConsultas, do apoio, conta consultas ao banco", () => {
  assert.deepEqual(achar((l) => /options\.logging *=/.test(l)), []);
});
test("toda regressão conta o erro que voltaria: no alto do arquivo de um erro só, ou logo acima de cada teste", () => {
  const comHistoria = new Set(lidos.filter(([, ls]) => ls[0].startsWith("/**") && !/^\/\*\* *(Regressão|Regressões)\W*\*\/$/.test(ls[0])).map(([f]) => f));
  assert.deepEqual(achar((l, antes) => /^test\(/.test(l) && !/^\/\/|\*\/$/.test(antes), (f) => f.startsWith("test/regressao/") && !comHistoria.has(f)), []);
});
