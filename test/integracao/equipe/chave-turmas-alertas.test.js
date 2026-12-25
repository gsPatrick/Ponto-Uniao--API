/** As rotas do painel para chave Pix de conta desativada, turmas e alertas. As contas de turma e de alerta têm teste próprio. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { enviados } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { CPF2, descer, limpar, modelos as M, novaEquipe, novoAutonomo, SENHA, subir } from "../../apoio/index.js";
import { LUGAR, mandarCarteira, TURMA } from "../../apoio/turmas.js";

before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo));
const CORPO = { tipo: "email", chave: "Nova.Chave@exemplo.com", senha: SENHA, identidade: "Chamada de vídeo com o documento na mão" };
async function cena(situacao = "desativada") {
  const a = await novoAutonomo(), eq = await novaEquipe(), pix = (s, extra = {}) => M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: "2026-12-18", semana: "2026-12-18", centavos: 8000, taxaCentavos: 0, situacao: s, chaveMascarada: "a•••@antes.com", idExterno: randomUUID(), ...extra });
  await eq.conta.update({ senhaHash: await guardarSenha(SENHA) });
  if (situacao !== "ativa") await a.conta.update({ situacao });
  return { a, eq, pix, url: `/v1/equipe/pessoas/${a.conta.id}/chave-pix` };
}
test("troca a chave: o Pix que espera vai para a nova, o já pago não muda, e a pessoa é avisada", async () => {
  const c = await cena(), [pago, espera] = [await c.pix("pago"), await c.pix("enviando", { dia: "2026-12-25" })];
  const r = ok(await c.eq.n.put(c.url, CORPO)); assert.equal(r.mudou, true); assert.notEqual(r.de, r.para); assert.ok(!JSON.stringify(r).includes("nova.chave@"), "a chave inteira não sai");
  await Promise.all([pago.reload(), espera.reload()]); assert.deepEqual([pago.chaveMascarada, espera.chaveMascarada], ["a•••@antes.com", r.para]);
  assert.equal(await M.Evento.count({ where: { contaId: c.a.conta.id, titulo: "Sua chave Pix mudou" } }), 1); assert.equal(enviados.filter((e) => e.para === c.a.conta.email).length, 1);
  const log = await M.Auditoria.findOne({ where: { acao: "pix.trocar.equipe" } }); assert.deepEqual([log.contaId, log.alvo, log.detalhe.identidade, log.detalhe.de, log.detalhe.para], [c.eq.conta.id, c.a.conta.id, CORPO.identidade, r.de, r.para]);
  assert.equal(ok(await c.eq.n.put(c.url, CORPO)).mudou, false, "a mesma chave não avisa de novo"); assert.equal(await M.Auditoria.count({ where: { acao: "pix.trocar.equipe" } }), 1);
});
test("não troca com senha errada, sem dizer como conferiu, com CPF de outra pessoa nem em conta ativa", async () => {
  const c = await cena(), antes = (await M.Autonomo.findByPk(c.a.conta.id)).pixCifrado, manda = (mais) => c.eq.n.put(c.url, { ...CORPO, ...mais });
  assert.ok((await manda({ senha: "outra-senha-9" })).status >= 400); assert.equal((await manda({ identidade: "vi" })).status, 400); nega(await manda({ tipo: "cpf", chave: CPF2 }), 422, "chave-de-outro"); assert.equal((await manda({ chave: "sem-arroba" })).status, 400);
  assert.equal((await manda({ pedido: randomUUID() })).status, 404); await c.a.conta.update({ situacao: "ativa" }); nega(await manda(), 422, "conta-ativa");
  assert.ok(antes.equals((await M.Autonomo.findByPk(c.a.conta.id)).pixCifrado)); assert.equal(await M.Auditoria.count({ where: { acao: "pix.trocar.equipe" } }), 0);
});
test("turma: cria, edita, marca em lote, desfaz e cancela pelo painel; a fila lembra da chamada", async () => {
  const c = await cena("ativa"), U = "/v1/equipe/turmas", t = ok(await c.eq.n.post(U, TURMA()), 201);
  ok(await c.a.n.post(LUGAR(t.id))); assert.equal(ok(await c.eq.n.get(`${U}/${t.id}`)).people.length, 1);
  assert.equal(ok(await c.eq.n.put(`${U}/${t.id}`, { ...TURMA(), name: "Outro nome" })).name, "Outro nome"); assert.equal(ok(await c.eq.n.get(U)).total, 1);
  const marcas = (marca) => c.eq.n.post(`${U}/${t.id}/marcas`, { contas: [c.a.conta.id], marca }); assert.equal((await marcas("concluiu")).status, 422);
  adiantar(10 * 864e5); assert.equal(ok(await c.eq.n.get("/v1/equipe/filas")).filas.turmas.quantos, 1);
  assert.equal(ok(await marcas("concluiu")).people[0].stage, "concluiu"); assert.equal(ok(await c.eq.n.get("/v1/equipe/filas")).filas.turmas.quantos, 0); assert.equal(ok(await marcas(null)).people[0].stage, "inscrita");
  const outra = ok(await c.eq.n.post(U, { ...TURMA(), date: "2027-12-01" }), 201); assert.equal(ok(await c.eq.n.post(`${U}/${outra.id}/cancelar`, { motivo: "O instrutor ficou doente" })).canceled, true);
});
test("alerta: entra na fila, abre a lista e é respondido uma vez, com nota", async () => {
  const c = await cena("ativa"), _ = await mandarCarteira(c.a, ["caixa"]), { id } = await M.Carteira.findOne(); ok(await c.eq.n.post(`/v1/equipe/carteiras/${id}/decisao`, { decisao: "recusar", recusa: "suspeita", nota: "As datas não batem com o contrato" }));
  assert.equal(ok(await c.eq.n.get("/v1/equipe/filas")).filas.alertas.quantos, 1); const [al] = ok(await c.eq.n.get("/v1/equipe/alertas?situacao=aberto")).itens; assert.equal(al.conta, c.a.conta.id);
  const url = `/v1/equipe/alertas/${al.id}/decisao`; assert.equal((await c.eq.n.post(url, { decisao: "limpar", nota: "curta" })).status, 400);
  assert.equal(ok(await c.eq.n.post(url, { decisao: "limpar", nota: "A pessoa mostrou o original" })).situacao, "limpo"); nega(await c.eq.n.post(url, { decisao: "confirmar", nota: "A pessoa mostrou o original" }), 422, "ja-decidido");
});
