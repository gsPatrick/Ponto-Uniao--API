/** Dúvidas e termos usam {chaves}. A pessoa nunca pode ler uma chave crua, nem o autônomo a taxa da empresa. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, navegador, novaEquipe, subir, trocarConteudo } from "../../apoio/index.js";

const URL = "/v1/equipe/conteudos";
before(subir); after(descer); beforeEach(limpar);
const pergunta = (a) => ({ q: "Uma pergunta?", a });
test("chave errada é recusada, e a certa chega pronta para a pessoa", async () => {
  const { n } = await novaEquipe(), lista = (await n.get(URL)).corpo;
  assert.ok(lista.chaves.todos.find((c) => c.nome === "repasse").valor.includes("sexta"));
  assert.deepEqual([lista.chaves.todos.some((c) => c.nome === "taxa"), lista.chaves.empresa.some((c) => c.nome === "taxa")], [false, true]);
  const enviar = (trabalhar, empresa = "Tudo certo.") => trocarConteudo(n, "duvidas", { trabalhar: [pergunta(trabalhar)], empresa: [pergunta(empresa)] });
  for (const errado of ["cai {repase}.", "cai {Repasse}.", "cai {repasse", "cai repasse}", "{taxa}"]) { const r = await enviar(errado); assert.equal(r.status, 400, errado); assert.match(JSON.stringify(r.corpo), /não existe/); }
  assert.equal((await enviar("Cai {repasse}.", "{taxa}")).status, 200);
  const { duvidas } = (await navegador().get("/v1/config")).corpo;
  assert.match(duvidas.trabalhar[0].a, /^Cai toda sexta\.$/); assert.doesNotMatch(JSON.stringify(duvidas), /\{[a-z_]+\}/);
});
