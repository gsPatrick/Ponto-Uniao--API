/** 26/12/2026: no modo manual, "Pagar fatura" mostrava um código vazio, e ninguém conseguia dar baixa. A empresa paga na chave do Ponto União, avisa, e a equipe confere. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, mesDe } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, somarDias, subir } from "../../apoio/index.js";

const D = "/v1/equipe/dinheiro/faturas";
before(subir); after(descer); beforeEach(limpar);
async function comFatura() {
  const loja = await novaEmpresa(), hoje = diaEm(agora());
  const f = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: mesDe(hoje), vencimento: somarDias(hoje, 3), fechadaEm: agora(), totalCentavos: 8800, taxaCentavos: 800, situacao: "aberta" });
  return { loja, f, eq: await novaEquipe(), cobrar: (metodo = "pix") => loja.n.post(`/v1/empresa/faturas/${f.id}/cobranca`, { metodo }), ver: async () => (await loja.n.get(`/v1/empresa/faturas/${f.id}`)).corpo };
}
test("a empresa avisa que pagou, a equipe confirma uma vez, e a fatura vira paga", async () => {
  const { loja, f, eq, cobrar, ver } = await comFatura(), c = (await cobrar()).corpo;
  assert.deepEqual([c.codigo, c.daEquipe, c.pix], ["", true, null], "sem chave cadastrada, a empresa combina com a equipe");
  assert.equal((await loja.n.put(`/v1/empresa/cobrancas/${c.id}/informada`)).status, 200);
  const outra = await cobrar(); assert.deepEqual([outra.status, outra.corpo.error], [409, "pagamento-informado"]); assert.match(outra.corpo.message, /nossa equipe/);
  adiantar(9 * 864e5); assert.equal((await cobrar()).corpo.error, "pagamento-informado", "espera a resposta da equipe, sem prazo"); assert.ok((await ver()).cobranca.informadaEm);
  const naFila = (await eq.n.get(`${D}?situacao=todas`)).corpo.itens[0]; assert.ok(naFila.informadaEm); assert.equal(naFila.informadaPor, loja.gestor.nome);
  const [a, b] = await Promise.all([1, 2].map(() => eq.n.post(`${D}/${f.id}/confirmar`, {}))); assert.deepEqual([a.status, b.status, a.corpo.state, b.corpo.state], [200, 200, "paga", "paga"]);
  const v = await ver(); assert.deepEqual([v.state, v.method, v.cobranca], ["paga", "Pix", null]);
  assert.equal(await M.Auditoria.count({ where: { acao: "fatura.confirmar", alvo: f.id } }), 1); assert.equal((await cobrar()).corpo.error, "ja-paga");
});
test("não chegou: a empresa lê o motivo e paga de novo; quem não avisou não é recusado", async () => {
  const { loja, f, eq, cobrar, ver } = await comFatura(), motivo = "Não achamos este Pix no extrato.";
  assert.equal((await eq.n.post(`${D}/${f.id}/recusar`, { motivo })).corpo.error, "nao-informada");
  const c = (await cobrar()).corpo; await loja.n.put(`/v1/empresa/cobrancas/${c.id}/informada`);
  assert.equal((await eq.n.post(`${D}/${f.id}/recusar`, { motivo })).corpo.state, "aberta"); assert.equal((await ver()).cobranca, null);
  const aviso = await M.Evento.findAll({ raw: true }); assert.ok(JSON.stringify(aviso).includes(motivo));
  assert.equal((await cobrar()).status, 201); assert.equal((await eq.n.post(`${D}/${f.id}/confirmar`, {})).corpo.state, "paga", "vale sem a empresa avisar");
});
test("boleto não existe no manual, e a resposta diz isso, sem culpar o banco; a empresa não confirma a própria fatura", async () => {
  const { loja, f, cobrar } = await comFatura(), r = await cobrar("boleto"); assert.equal(r.corpo.error, "so-pix"); assert.match(r.corpo.message, /Pix/);
  assert.ok((await loja.n.post(`${D}/${f.id}/confirmar`, {})).status >= 401);
});
test("a planilha das faturas traz a taxa em uma linha", async () => {
  const { loja } = await comFatura(), linhas = (await loja.n.get("/v1/empresa/faturas.csv")).corpo.toString().trim().split("\r\n");
  assert.equal(linhas.length, 2); assert.match(linhas[1], /"Taxa do Ponto União".*"8,00"$/);
});
