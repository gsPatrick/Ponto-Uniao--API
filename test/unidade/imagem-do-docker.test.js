// A imagem vai para o servidor. Segredo e arquivo de pessoa nunca entram nela.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("a imagem do Docker não leva segredo, arquivo de pessoa nem teste", () => {
  const fora = readFileSync(".dockerignore", "utf8").split("\n");
  for (const f of [".env", ".env.*", ".git", "node_modules", "armazenamento", "test"]) assert.ok(fora.includes(f), f);
});

test("a imagem atualiza o banco antes de abrir a API, e não roda como root", () => {
  const receita = readFileSync("Dockerfile", "utf8");
  assert.match(receita, /migrate\.js && exec node app\.js/);
  assert.match(receita, /^USER node$/m);
});
