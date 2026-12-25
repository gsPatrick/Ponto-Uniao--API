/** Nenhuma rota da equipe abre para autônomo, gestor ou visitante. A lista sai dos próprios roteadores: rota nova entra sozinha. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, navegador, novaEmpresa, novaEquipe, novoAutonomo, novoGestor, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = new URL("../../src/routes/", import.meta.url), ALVO = "00000000-0000-4000-8000-000000000000";
/** Toda rota montada em /v1/equipe: [método, caminho]. */
async function rotasDaEquipe() {
  const texto = readFileSync(new URL("index.js", BASE), "utf8"), rotas = [];
  for (const [, base, nome] of texto.matchAll(/\.use\("(\/v1\/equipe[^"]*)", (\w+)\)/g)) {
    const [, padrao, nomeados, arquivo] = [...texto.matchAll(/import (?:(\w+))?(?:, )?(?:\{([^}]*)\})? from "([^"]+)"/g)].find(([, d, n]) => d === nome || n?.split(/,| as /).some((x) => x.trim() === nome));
    const original = nomeados?.split(",").map((x) => x.trim().split(" as ")).find((x) => x.at(-1) === nome)?.[0];
    const modulo = await import(new URL(arquivo, BASE));
    const roteador = padrao === nome ? modulo.default : modulo[original];
    for (const { route } of roteador.stack) if (route) for (const metodo of Object.keys(route.methods)) rotas.push([metodo, base + route.path.replace(/:\w+/g, ALVO)]);
  }
  return rotas;
}
test("toda rota da equipe recusa visitante, autônomo e gestor de qualquer papel", async () => {
  const rotas = await rotasDaEquipe(); assert.ok(rotas.length > 40, `só ${rotas.length} rotas encontradas`);
  const loja = await novaEmpresa(), quem = { visitante: navegador(), autonomo: (await novoAutonomo()).n, dono: loja.n, gerente: (await novoGestor(loja.empresa, "gerente")).n, financeiro: (await novoGestor(loja.empresa, "financeiro")).n };
  const abertas = [];
  for (const [nome, n] of Object.entries(quem)) for (const [metodo, url] of rotas) {
    const { status } = await n[metodo](url, metodo === "get" ? undefined : {});
    if (![401, 403].includes(status)) abertas.push(`${nome}: ${metodo} ${url} respondeu ${status}`);
  }
  assert.deepEqual(abertas, []);
});
test("o que é só do dono recusa o resto da equipe, até para ler", async () => {
  const { n } = await novaEquipe(), doDono = (await rotasDaEquipe()).filter(([, u]) => /\/(gateway|donos)|\/assumir$/.test(u)); assert.equal(doDono.length, 17);
  for (const [metodo, url] of doDono) { const r = await n[metodo](url, metodo === "get" ? undefined : {}); assert.deepEqual([r.status, r.corpo.error], [403, "so-o-dono"], `${metodo} ${url}`); }
});
test("a equipe, com o dono, passa por todas elas: nenhuma recusa por permissão", async () => {
  const { n } = await novaEquipe({ dono: true }), fechadas = [];
  for (const [metodo, url] of await rotasDaEquipe()) { const { status } = await n[metodo](url, metodo === "get" ? undefined : {}); if ([401, 403].includes(status) || status >= 500) fechadas.push(`${metodo} ${url} respondeu ${status}`); }
  assert.deepEqual(fechadas, []);
});
test("toda rota da equipe está em Painel-Rotas.md, e o documento não cita rota que não existe", async () => {
  const igual = ([m, u]) => `${m.toUpperCase()} ${u.replace("/v1/equipe", "").replace(/:\w+/g, ":x").replaceAll(ALVO, ":x")}`;
  const escritas = [...readFileSync(new URL("../../src/documentacao/features/Painel-Rotas.md", import.meta.url), "utf8").matchAll(/^### (GET|POST|PUT|PATCH|DELETE) (\S+)$/gm)].map(([, m, u]) => igual([m, u]));
  assert.deepEqual(escritas.toSorted(), (await rotasDaEquipe()).map(igual).toSorted());
});
