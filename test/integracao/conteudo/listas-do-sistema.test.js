/** As listas de Sistema que a API ainda não guardava como a tela edita: os tamanhos da camiseta e o que está desligado nos assuntos do suporte e nas dúvidas. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, navegador, novaEquipe, novoAutonomo, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const publico = async () => (await navegador().get("/v1/config")).corpo;
test("tamanho da camiseta: criar, desligar e trocar o nome vale na tela e no pedido; quem já pediu continua com o dele", async () => {
  await trocarRegras({ CAMISETA_VALOR: 0 });
  const { n } = await novaEquipe(), a = await novoAutonomo(), b = await novoAutonomo(), pedir = (x, tamanho) => x.n.post("/v1/autonomo/camiseta", { tamanho, modo: "retirada" });
  assert.deepEqual((await publico()).camiseta.tamanhos, ["PP", "P", "M", "G", "GG", "XG"]); assert.equal((await pedir(a, "PP")).status, 201);
  const r = await trocarConteudo(n, "camiseta", (v) => ({ ...v, tamanhos: [...v.tamanhos.map((t) => ({ ...t, ligado: t.id !== "pp" })), { id: "infantil", nome: "Infantil", ligado: true }] })); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual((await publico()).camiseta.tamanhos, ["P", "M", "G", "GG", "XG", "Infantil"]);
  const nao = await pedir(b, "PP"); assert.deepEqual([nao.status, nao.corpo.message, nao.corpo.campo], [400, "Escolha um tamanho.", "tamanho"]); assert.equal((await pedir(b, "Infantil")).status, 201);
  assert.equal((await a.n.get("/v1/autonomo/camiseta")).corpo.camiseta.tamanho, "PP");
  const vazio = await trocarConteudo(n, "camiseta", (v) => ({ ...v, tamanhos: v.tamanhos.map((t) => ({ ...t, ligado: false })) })); assert.deepEqual([vazio.status, vazio.corpo.message], [400, "Deixe pelo menos um tamanho ligado."]);
});
test("assunto e dúvida desligados ficam guardados para a equipe, com as mesmas regras de texto, e ninguém de fora lê", async () => {
  const { n } = await novaEquipe(), vazia = { suporte: [], problema: [] };
  const s = await trocarConteudo(n, "assuntos", (v) => ({ ...v, desligados: { autonomo: { suporte: ["Assunto guardado"], problema: [] }, empresa: vazia } })); assert.equal(s.status, 200, JSON.stringify(s.corpo));
  const d = await trocarConteudo(n, "duvidas", (v) => ({ ...v, desligadas: { trabalhar: [{ q: "Dúvida guardada?", a: "O Pix cai {repasse}." }], empresa: [] } })); assert.equal(d.status, 200, JSON.stringify(d.corpo));
  const c = await publico(); assert.ok(!/Assunto guardado|Dúvida guardada/.test(JSON.stringify(c))); assert.deepEqual(Object.keys(c.suporte.assuntos), ["autonomo", "empresa"]); assert.deepEqual(Object.keys(c.duvidas), ["trabalhar", "empresa"]);
  assert.deepEqual((await n.get("/v1/equipe/conteudos/assuntos")).corpo.valor.desligados.autonomo.suporte, ["Assunto guardado"]); assert.equal((await n.get("/v1/equipe/conteudos/duvidas")).corpo.valor.desligadas.trabalhar[0].q, "Dúvida guardada?");
  const taxa = await trocarConteudo(n, "duvidas", (v) => ({ ...v, desligadas: { trabalhar: [{ q: "Quanto custa?", a: "A taxa é de 10%." }], empresa: [] } })); assert.equal(taxa.status, 400); assert.match(taxa.corpo.message, /^Tire/);
});
test("histórico com os valores inteiros: antes é o que valia naquela chave, mesmo com trocas de outras no meio", async () => {
  const { n } = await novaEquipe(), muda = async (chave, fn) => assert.equal((await trocarConteudo(n, chave, fn)).status, 200), H = "/v1/equipe/conteudos/historico";
  await muda("dicas", (v) => v.map((d) => (d.id === "d1" ? { ...d, title: "Primeira troca" } : d))); await muda("cursos", (v) => v.map((c) => (c.id === "caixa" ? { ...c, minutes: 9 } : c))); await muda("dicas", (v) => v.toReversed());
  const { itens, total } = (await n.get(`${H}?valores=sim`)).corpo, [ordem, curso, titulo] = itens; assert.equal(total, 3);
  assert.deepEqual([ordem.chave, curso.chave, titulo.chave], ["dicas", "cursos", "dicas"]); assert.deepEqual(ordem.antes, titulo.valor); assert.deepEqual(ordem.valor, ordem.antes.toReversed());
  assert.notEqual(titulo.antes[0].title, "Primeira troca"); assert.equal(curso.valor.find((c) => c.id === "caixa").minutes, 9); assert.notEqual(curso.antes.find((c) => c.id === "caixa").minutes, 9);
  assert.ok(!("valor" in (await n.get(H)).corpo.itens[0])); assert.equal((await n.get(`${H}?valores=talvez`)).status, 400);
});
