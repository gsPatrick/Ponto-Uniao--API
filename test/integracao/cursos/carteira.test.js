/** Carteira de trabalho em PDF, cursos presenciais e o que cada um libera. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { decidirCarteira, listarCarteiras } from "../../../src/features/cursos/carteira-decidir.service.js";
import { funcaoLiberada } from "../../../src/features/cursos/cursos.service.js";
import { somarUteis } from "../../../src/utils/dia-util.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const mandar = async (a, funcoes = ["caixa"], corpo = PDF) => {
  const e = (await a.n.post("/v1/cursos/carteira")).corpo; const posto = await a.n.put(e.enviarPara, corpo);
  return posto.status === 200 ? a.n.post("/v1/cursos/carteira/confirmar", { arquivo: e.id, funcoes }) : posto;
};
const ver = async (a) => (await a.n.get("/v1/cursos")).corpo;

test("envio: opcional, só em PDF, só funções que existem, um por vez, com prazo em dias úteis", async () => {
  const a = await novoAutonomo(); assert.equal((await ver(a)).carteira, null);
  assert.equal((await mandar(a, [])).status, 400); assert.equal((await mandar(a, ["nada"])).corpo.error, "funcao");
  assert.equal((await mandar(a, ["caixa"], PNG)).corpo.error, "so-pdf");
  const r = await mandar(a, ["caixa", "caixa"]); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual([r.corpo.situacao, r.corpo.funcoes, r.corpo.ate], ["analise", ["caixa"], somarUteis(diaEm(agora()), 3)]);
  assert.equal((await a.n.post("/v1/cursos/carteira")).corpo.error, "em-analise");
  assert.equal((await a.n.get("/v1/autonomo/base")).corpo.apoio?.carteira?.situacao ?? (await ver(a)).carteira.situacao, "analise");
  assert.deepEqual((await ver(a)).trainings, [], "em análise ainda não libera");
});

test("aceita: libera a função na reserva, sem contar como curso; o curso feito depois conta", async () => {
  const [a, eq] = [await novoAutonomo(), await novaEquipe()]; await mandar(a);
  const [c] = (await listarCarteiras({ limite: 10, cursor: 0 })).itens; assert.deepEqual([c.funcoes[0].name, c.nome.length > 0, !!c.arquivo], ["Operador de caixa", true, true]);
  await assert.rejects(decidirCarteira(eq.conta, c.id, { decisao: "aceitar", funcoes: ["limpeza"] }), { code: "funcao" });
  await decidirCarteira(eq.conta, c.id, { decisao: "aceitar" }, "1.1.1.1"); await assert.rejects(decidirCarteira(eq.conta, c.id, { decisao: "aceitar" }), { code: "ja-decidido" });
  const v = await ver(a); assert.deepEqual([v.carteira.situacao, v.carteira.liberadas, v.trainings], ["aceita", ["caixa"], ["caixa"]]);
  const curso = v.itens.find((x) => x.id === "caixa"); assert.deepEqual([curso.pelaCarteira, curso.em], [true, null]);
  const selo = async () => (await a.n.get("/v1/autonomo/conquistas")).corpo.itens.find((x) => x.name === "Primeiro curso").ok; assert.equal(await selo(), false);
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, titulo: "Função liberada" } }), 1); assert.equal(await M.Auditoria.count({ where: { acao: "carteira.aceitar" } }), 1);
  assert.equal((await a.n.post("/v1/cursos/caixa/concluir")).status, 200); assert.equal(await selo(), true);
  assert.equal((await mandar(a)).corpo.error, "ja-liberada");
});

test("recusada: precisa de motivo, a pessoa lê e envia de novo", async () => {
  const [a, eq] = [await novoAutonomo(), await novaEquipe()]; await mandar(a); const c = await M.Carteira.findOne();
  await assert.rejects(decidirCarteira(eq.conta, c.id, { decisao: "recusar", motivo: "O PDF não serve." }), { code: "recusa" });
  await decidirCarteira(eq.conta, c.id, { decisao: "recusar", recusa: "incompleto", motivo: "O PDF não mostra a função de caixa." });
  const v = await ver(a); assert.deepEqual([v.carteira.situacao, v.carteira.motivo, v.trainings], ["recusada", "Falta uma parte do documento. Envie de novo, com todas as páginas. O PDF não mostra a função de caixa.", []]);
  adiantar(6e4); assert.equal((await mandar(a)).corpo.situacao, "analise"); assert.equal(await M.Carteira.count(), 2);
});

test("cada um só mexe na sua: sem conta, gestor e arquivo de outra pessoa", async () => {
  const [a, b, g] = [await novoAutonomo(), await novoAutonomo(), await novaEmpresa()];
  assert.equal((await navegador().get("/v1/cursos/carteira")).status, 401); assert.equal((await g.n.post("/v1/cursos/carteira")).status, 401);
  const e = (await a.n.post("/v1/cursos/carteira")).corpo; await a.n.put(e.enviarPara, PDF);
  assert.equal((await b.n.post("/v1/cursos/carteira/confirmar", { arquivo: e.id, funcoes: ["caixa"] })).corpo.error, "sem-arquivo");
  await mandar(a); assert.notEqual((await b.n.get((await ver(a)).carteira.arquivo)).status, 200);
});

test("dois envios ao mesmo tempo: só um entra na fila", async () => {
  const a = await novoAutonomo(); const e = (await a.n.post("/v1/cursos/carteira")).corpo; await a.n.put(e.enviarPara, PDF);
  const rs = await Promise.all([1, 2].map(() => a.n.post("/v1/cursos/carteira/confirmar", { arquivo: e.id, funcoes: ["caixa"] })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]); assert.equal(await M.Carteira.count(), 1);
});

test("trocar a carteira aceita: fecha a função para reserva nova até a resposta, sem derrubar a reserva feita nem o curso", async () => {
  const [a, eq, e] = [await novoAutonomo(), await novaEquipe(), await novaEmpresa()], unidade = e.unidades[0];
  const missao = (dias) => novaMissao({ empresa: e.empresa, unidade, emHoras: 24 * dias, funcao: "padaria" });
  const reservar = async (m) => (await a.n.post(`/v1/missoes/${m.id}/reserva`)).corpo;
  const [m1, m2] = [await missao(1), await missao(2)];
  const livres = () => Promise.all(["padaria", "acougue", "estoque", "nada"].map((f) => funcaoLiberada(a.conta.id, f)));
  assert.deepEqual(await livres(), [false, false, true, false]);
  await mandar(a, ["padaria", "acougue"]); await decidirCarteira(eq.conta, (await M.Carteira.findOne()).id, { decisao: "aceitar" });
  assert.deepEqual(await livres(), [true, true, true, false]);
  assert.equal((await reservar(m1)).error, undefined); assert.equal((await a.n.post("/v1/cursos/acougue/concluir")).status, 200);

  adiantar(6e4); const troca = await mandar(a, ["limpeza"]); assert.equal(troca.status, 200, JSON.stringify(troca.corpo));
  assert.deepEqual([troca.corpo.situacao, troca.corpo.liberadas, [...troca.corpo.funcoes].sort()], ["analise", [], ["limpeza", "padaria"]], "a função antiga volta para a fila junto");
  assert.deepEqual(await livres(), [false, true, true, false], "o açougue continua pelo curso");
  assert.equal((await reservar(m2)).error, "carteira-em-analise"); assert.equal(await M.Participacao.count({ where: { missaoId: m1.id, contaId: a.conta.id, situacao: ["reservada", "confirmada"] } }), 1);

  await decidirCarteira(eq.conta, (await M.Carteira.findOne({ where: { situacao: "analise" } })).id, { decisao: "aceitar" });
  assert.deepEqual(await livres(), [true, true, true, false]); assert.equal((await reservar(m2)).error, undefined);
});
