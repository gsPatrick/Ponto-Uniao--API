/** O painel vê as reservas de uma pessoa, cancela as escolhidas e desfaz falta fora do prazo da loja. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const NOTA = "Documento com sinais de montagem";
async function cena() {
  const e = await novaEmpresa(), a = await novoAutonomo(), eq = await novaEquipe(), ms = [];
  for (const [h, situacao] of [[-1, "presente"], [72, "reservada"], [24, "confirmada"]]) ms.push(await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: h, vagas: 1, pessoas: [[a.conta, situacao]] }));
  return { ...e, a, eq, ms, url: `/v1/equipe/pessoas/${a.conta.id}/reservas` };
}
test("quem está dentro da loja vem à parte, com o contato; as futuras, da mais próxima à mais distante", async () => {
  const c = await cena(), r = ok(await c.eq.n.get(c.url));
  assert.deepEqual([r.agora.map((x) => x.mission), r.futuras.map((x) => x.mission)], [[c.ms[0].id], [c.ms[2].id, c.ms[1].id]]);
  for (const x of [...r.agora, ...r.futuras]) assert.ok(x.name && Number.isFinite(x.start) && x.hours > 0, "a tela monta o horário com início e horas");
  assert.deepEqual(Object.keys(r.agora[0].contact), ["phone", "email"]);
  assert.equal((await c.eq.n.get(`/v1/equipe/pessoas/${randomUUID()}/reservas`)).status, 404);
});
test("cancela as escolhidas, diz o que não deu, e o motivo nunca chega à pessoa nem à loja", async () => {
  const c = await cena(), { agora, futuras } = ok(await c.eq.n.get(c.url)), corpo = { reservas: [futuras[0].id, agora[0].id], motivo: NOTA }, chave = { "idempotency-key": randomUUID() };
  const r = ok(await c.eq.n.post(`${c.url}/cancelar`, corpo, chave));
  assert.deepEqual([r.canceladas, r.naoDeu.map((x) => [x.id, x.motivo])], [[futuras[0].id], [[agora[0].id, "ja-entrou"]]]);
  assert.deepEqual(ok(await c.eq.n.post(`${c.url}/cancelar`, corpo, chave)), r, "a mesma chave devolve a mesma resposta");
  assert.deepEqual(ok(await c.eq.n.get(c.url)).futuras.map((x) => x.id), [futuras[1].id]);
  assert.ok(!JSON.stringify(await M.Evento.findAll()).includes("montagem")); assert.equal((await M.Auditoria.findAll({ where: { acao: "reserva.cancelar" } }))[0].detalhe.motivo, NOTA);
  for (const errado of [{ reservas: [], motivo: NOTA }, { reservas: [futuras[1].id], motivo: "curto" }]) assert.equal((await c.eq.n.post(`${c.url}/cancelar`, errado)).status, 400);
});
test("a equipe desfaz a falta depois do prazo da loja, com motivo e registro", async () => {
  const c = await cena(), [m] = c.ms, p = await M.Participacao.findOne({ where: { missaoId: m.id } }); await p.update({ situacao: "confirmada" });
  ok(await c.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${c.a.conta.id}/falta`)); adiantar(80 * 36e5);
  const url = `/v1/equipe/missoes/faltas/${p.id}/desfazer`; assert.equal((await c.eq.n.post(url, { motivo: "curto" })).status, 400);
  assert.deepEqual(ok(await c.eq.n.post(url, { motivo: "A loja marcou a pessoa errada" })), { id: p.id, status: "confirmada" });
  assert.equal((await M.Auditoria.findOne({ where: { acao: "falta.desfazer.equipe" } })).contaId, c.eq.conta.id); assert.equal((await c.eq.n.post(url, { motivo: "A loja marcou a pessoa errada" })).status, 422);
});
test("o painel conta como suspenso só quem ainda está: a que acaba hoje mais cedo não entra", async () => {
  const c = await cena(), hora = 36e5, dia = (d) => d.toISOString().slice(0, 10), nova = (de, ate) => M.Suspensao.create({ contaId: c.a.conta.id, desde: dia(de), ate: dia(ate), inicioEm: de, fimEm: ate });
  const quantos = async () => ok(await c.eq.n.get("/v1/equipe/painel")).contas.suspensos;
  await nova(new Date(Date.now() - 24 * hora), new Date(Date.now() - 1000)); assert.equal(await quantos(), 0);
  await nova(new Date(Date.now() - hora), new Date(Date.now() + hora)); assert.equal(await quantos(), 1);
});
test("a lista de empresas diz se o bloqueio é da dívida ou da equipe", async () => {
  const c = await cena(), origem = async () => ok(await c.eq.n.get("/v1/equipe/contas?area=empresa")).itens[0].origem; assert.equal(await origem(), null);
  await c.empresa.update({ situacao: "bloqueada", bloqueioOrigem: "divida" }); assert.equal(await origem(), "divida");
  await c.empresa.update({ bloqueioOrigem: null }); assert.equal(await origem(), "equipe"); assert.equal(ok(await c.eq.n.get("/v1/equipe/contas?area=autonomo")).itens[0].origem, null);
});
