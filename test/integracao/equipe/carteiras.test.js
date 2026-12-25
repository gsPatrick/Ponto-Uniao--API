/** A equipe responde a carteira de trabalho pelo painel e compara com a que já valia. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir } from "../../apoio/index.js";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"), URL = "/v1/equipe/carteiras";
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
async function mandar(a, funcoes) {
  const e = (await a.n.post("/v1/cursos/carteira")).corpo; await a.n.put(e.enviarPara, PDF);
  const r = await a.n.post("/v1/cursos/carteira/confirmar", { arquivo: e.id, funcoes }); assert.equal(r.status, 200, JSON.stringify(r.corpo));
}
test("a carteira trocada aparece ao lado da que foi aceita antes", async () => {
  const [a, eq] = [await novoAutonomo(), await novaEquipe()];
  await mandar(a, ["caixa"]);
  const [primeira] = (await eq.n.get(URL)).corpo.itens;
  assert.equal(primeira.anterior, null, "no primeiro envio não há com o que comparar");
  assert.equal((await eq.n.get("/v1/equipe/painel")).corpo.filas.carteiras.quantos, 1);
  assert.equal((await eq.n.post(`${URL}/${primeira.id}/decisao`, { decisao: "recusar", motivo: "Não serviu para nós." })).status, 400);
  assert.equal((await eq.n.post(`${URL}/${primeira.id}/decisao`, { decisao: "aceitar" })).corpo.situacao, "aceita");
  adiantar(6e4); await mandar(a, ["padaria"]);
  const [troca] = (await eq.n.get(URL)).corpo.itens;
  assert.deepEqual([troca.anterior.aceitas, /^\d{4}-\d\d-\d\d$/.test(troca.anterior.aceitaEm), !!troca.arquivo], [["caixa"], true, true]);
  assert.equal(await M.Auditoria.count({ where: { acao: "carteira.aceitar", contaId: eq.conta.id } }), 1);
});
test("duas respostas à mesma carteira: só a primeira vale", async () => {
  const [a, eq] = [await novoAutonomo(), await novaEquipe()]; await mandar(a, ["caixa"]);
  const { id } = await M.Carteira.findOne();
  const r = await Promise.all([eq.n.post(`${URL}/${id}/decisao`, { decisao: "aceitar" }), eq.n.post(`${URL}/${id}/decisao`, { decisao: "recusar", recusa: "incompleto", motivo: "O PDF não mostra a função." })]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 422]);
});
test("aceite em parte libera só as funções marcadas; recusa sem motivo não passa", async () => {
  const [a, eq] = [await novoAutonomo(), await novaEquipe()]; await mandar(a, ["caixa", "padaria"]);
  const { id } = await M.Carteira.findOne(), url = `${URL}/${id}/decisao`;
  assert.equal((await eq.n.post(url, { decisao: "recusar" })).status, 400);
  const r = await eq.n.post(url, { decisao: "aceitar", funcoes: ["caixa"], motivo: "A padaria não aparece no PDF." }); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const c = await M.Carteira.findByPk(id); assert.deepEqual([c.situacao, c.aceitas], ["aceita", ["caixa"]]);
  assert.equal((await a.n.post(url, { decisao: "aceitar" })).status, 401, "a pessoa não decide a própria carteira");
});
