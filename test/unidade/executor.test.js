/** O executor é o que diz se o projeto está bom: um engano aqui esconde todos os outros. */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { anotarNovas, bancoDeTeste, daParte, resumoDe } from "../apoio/banco-de-teste.js";
import { congelar } from "../apoio/copia.js";
import { acharTestes, resumir } from "../apoio/partes.js";
import { daMaisNovaAte } from "../apoio/desfazer.js";
import { abrirRodada, conferirEspaco, livresMB } from "../apoio/rodada.js";

const CASA = "postgres://localhost:5432/";
test("só entra em banco deste computador que termine em _test", () => {
  for (const nome of ["ponto_uniao_test", "ponto_uniao_j1_test"]) assert.equal(bancoDeTeste(CASA + nome), CASA + nome);
  for (const ruim of [`${CASA}ponto_uniao_dev`, `${CASA}ponto_uniao_test_antigo`, `${CASA}postgres`, CASA, "", undefined, "postgres://banco.exemplo.com/x_test", `${CASA}x_test?host=banco.exemplo.com`, `${CASA}x%22_test`, "mysql://localhost/x_test"]) assert.throws(() => bancoDeTeste(ruim), String(ruim));
  assert.throws(() => bancoDeTeste(`${CASA}ponto_uniao_test`, "_carga_test"), "a carga não entra no banco dos outros testes");
});
test("cada parte tem o seu banco", () => {
  const nomes = [1, 2, 3, 4].map((n) => daParte(`${CASA}ponto_uniao_test`, n));
  assert.equal(new Set(nomes).size, 4); assert.equal(nomes[0], `${CASA}ponto_uniao_p1_test`); assert.equal(daParte(`${CASA}a_{n}_test`, 3), `${CASA}a_3_test`);
});
test("acha os testes soltos e os das subpastas, uma vez cada, e deixa a carga de fora", (t) => {
  const raiz = mkdtempSync(join(tmpdir(), "ponto-executor-")); t.after(() => rmSync(raiz, { recursive: true }));
  for (const f of ["test/a.test.js", "test/unidade/b.test.js", "test/integracao/missoes/c.test.js", "test/carga/d.test.js", "test/apoio/e.js"]) { mkdirSync(join(raiz, f, ".."), { recursive: true }); writeFileSync(join(raiz, f), ""); }
  const so = (...p) => acharTestes(raiz, p).map((f) => relative(raiz, f));
  assert.deepEqual(so(), ["test/a.test.js", "test/integracao/missoes/c.test.js", "test/unidade/b.test.js"]);
  assert.deepEqual(so("test/unidade", "test/unidade/b.test.js"), ["test/unidade/b.test.js"]);
  assert.throws(() => so("test/nao-existe"), /Não existe/);
});
test("qualquer falha, em qualquer parte, reprova tudo", () => {
  const bom = { nome: "x", ok: true, linha: 1 }, r = (arquivo, testes, codigo = 0) => ({ arquivo, codigo, testes, resto: "" });
  const falhou = (resultados, extra) => resumir({ arquivos: ["a", "b"], resultados, ...extra }).falhou;
  assert.equal(falhou([r("a", [bom]), r("b", [bom])]), false);
  assert.equal(falhou([r("a", [bom]), r("b", [{ ...bom, ok: false, erro: "" }], 1)]), true, "teste vermelho");
  assert.equal(falhou([r("a", [bom])]), true, "arquivo que não rodou");
  assert.equal(falhou([r("a", [bom]), r("b", [])]), true, "arquivo sem teste");
  assert.equal(falhou([r("a", [bom]), r("b", [{ ...bom, pulado: true }])]), true, "teste pulado");
  const { texto } = resumir({ arquivos: ["a"], resultados: [r("a", [bom, { ...bom, pulado: true, porque: "sem o site ao lado" }])] });
  assert.match(texto, /está pulado: x \(sem o site ao lado\)/); assert.match(texto, /1 passaram, 0 falharam, 1 pulados/, "pulado aparece, e não conta como certo");
  assert.equal(falhou([r("a", [bom]), r("b", [bom], 1)]), true, "erro fora dos testes");
  assert.equal(falhou([r("a", [bom]), r("b", [bom])], { paradas: ["banco"] }), true, "parte que parou");
});
test("com pouco espaço no disco, avisa e não começa", () => {
  assert.throws(() => conferirEspaco(4096, 4095), /Pouco espaço no disco: 4095 MB livres/); assert.doesNotThrow(() => conferirEspaco(4096, 4096)); assert(livresMB() > 0);
});
test("a limpeza apaga só a pasta da própria rodada, e diz o que sobrou nela", (t) => {
  const outra = mkdtempSync(join(tmpdir(), "ponto-rodada-")); t.after(() => rmSync(outra, { recursive: true, force: true }));
  const rodada = abrirRodada(); mkdirSync(join(rodada.pasta, "arquivos-1")); writeFileSync(join(rodada.pasta, "esquecido.txt"), "");
  assert.deepEqual(rodada.fechar({ esperados: ["arquivos-"] }), ["esquecido.txt"]);
  assert.equal(existsSync(rodada.pasta), false); assert.equal(existsSync(outra), true, "pasta de outra rodada, com o mesmo começo de nome, fica"); assert.deepEqual(rodada.fechar(), []);
});
test("a cópia parada leva a API e o site, e deixa segredo e arquivo pesado de fora", (t) => {
  const casa = mkdtempSync(join(tmpdir(), "ponto-copia-")); t.after(() => rmSync(casa, { recursive: true }));
  const api = join(casa, "Ponto-Uniao--API"), por = (f) => { mkdirSync(join(casa, f, ".."), { recursive: true }); writeFileSync(join(casa, f), "antes"); };
  for (const f of ["Ponto-Uniao--API/src/a.js", "Ponto-Uniao--API/src/armazenamento/b.js", "Ponto-Uniao--API/armazenamento/doc.pdf", "Ponto-Uniao--API/.env", "Ponto-Uniao--API/.env.test", "Ponto-Uniao--API/node_modules/x/i.js", "Ponto-Uniao--FRONT/lib/fee.js", "Ponto-Uniao--FRONT/.env.local", "Ponto-Uniao--FRONT/node_modules/y/i.js"]) por(f);
  const pasta = join(casa, "rodada"); mkdirSync(pasta);
  const copia = congelar(`${api}/`, pasta), tem = (f) => existsSync(join(copia, f));
  assert.deepEqual(["src/a.js", "src/armazenamento/b.js", ".env.test", "node_modules/x/i.js", "../Ponto-Uniao--FRONT/lib/fee.js"].filter((f) => !tem(f)), []);
  assert.deepEqual([".env", "armazenamento", "../Ponto-Uniao--FRONT/.env.local"].filter(tem), []);
  por("Ponto-Uniao--API/src/c.js"); assert.equal(tem("src/c.js"), false, "arquivo novo no projeto não entra na rodada que já começou");
});
// 25/12/2026: o ponto de volta ficou sem src/providers/armazenamento, e a rodada passou porque copiava a pasta de trabalho.
test("com Git, a cópia leva só o que ele guardaria: código ignorado por engano falta na rodada", (t) => {
  const casa = mkdtempSync(join(tmpdir(), "ponto-copia-")); t.after(() => rmSync(casa, { recursive: true }));
  const api = join(casa, "Ponto-Uniao--API"), por = (f, texto = "") => { mkdirSync(join(api, f, ".."), { recursive: true }); writeFileSync(join(api, f), texto); };
  for (const f of ["src/a.js", "src/apagado.js", "src/armazenamento/b.js", "armazenamento/doc.pdf", ".env", ".env.test", "node_modules/x/i.js"]) por(f);
  por(".gitignore", "node_modules/\narmazenamento/\n.env\n.env.test\n");
  for (const args of [["init", "-q"], ["add", "."]]) execFileSync("git", args, { cwd: api });
  por("src/novo com espaço.js"); rmSync(join(api, "src/apagado.js"));
  const pasta = join(casa, "rodada"); mkdirSync(pasta);
  const copia = congelar(`${api}/`, pasta), tem = (f) => existsSync(join(copia, f));
  assert.deepEqual(["src/a.js", "src/novo com espaço.js", ".env.test", "node_modules/x/i.js"].filter((f) => !tem(f)), []);
  assert.deepEqual(["src/armazenamento/b.js", "src/apagado.js", "armazenamento", ".env", ".git"].filter(tem), []);
});
test("anotar migração nova não troca a soma de uma antiga, nem se ela mudou", (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "ponto-migracoes-")); t.after(() => rmSync(pasta, { recursive: true }));
  for (const f of ["001-a.js", "002-b.js", "003-c.js"]) writeFileSync(join(pasta, f), `mudou ${f}`);
  const antes = { "001-a.js": "soma antiga", "003-c.js": resumoDe(join(pasta, "003-c.js")) }, { novas, somas } = anotarNovas(antes, pasta);
  assert.deepEqual(novas, ["002-b.js"]); assert.equal(somas["001-a.js"], "soma antiga"); assert.equal(somas["003-c.js"], antes["003-c.js"]); assert.deepEqual(Object.keys(somas), ["001-a.js", "002-b.js", "003-c.js"]);
});
test("desfazer até uma migração começa sempre pela mais nova", () => {
  assert.deepEqual(daMaisNovaAte(["001-a.js", "053-c.js", "029-b.js", "LEIA.md"], "029-b.js"), ["053-c.js", "029-b.js"]); assert.throws(() => daMaisNovaAte(["001-a.js"], "009-x.js"), /Não existe/);
});
// 25/12/2026: a falha do banco aparecia só como "Error", e a causa se perdia.
test("a falha do banco mostra o código e a mensagem que o Postgres mandou", async () => {
  const { default: relator } = await import("../apoio/relator.js");
  const erro = Object.assign(new Error("canceling statement due to statement timeout"), { stack: "Error\n    at Query.run", original: { code: "57014" } });
  let saida = ""; for await (const t of relator([{ type: "test:fail", data: { name: "x", details: { error: { cause: erro } } } }])) saida += t;
  assert.match(saida, /\[57014\] canceling statement due to statement timeout/); assert.match(saida, /at Query\.run/);
});
