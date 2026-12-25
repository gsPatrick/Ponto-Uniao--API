/** Falta desfeita por dois lados ao mesmo tempo: uma vale, e o saldo é cobrado uma vez. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { desfazerFaltaPelaEquipe } from "../../src/features/empresa-missoes/desfazer-falta.service.js";
import { derrubarReservas } from "../../src/features/tarefas/reservas-suspensas.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const MOTIVO = "A loja marcou a pessoa errada";
const conta = (acao) => M.Movimento.count({ where: { texto: acao } });
async function cena(quantas = 1) {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades, a = await novoAutonomo(), missoes = [];
  for (let i = 0; i < quantas; i++) missoes.push(await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -1, pagaAntes: true, taxaPct: 10, pessoas: [[a.conta, "confirmada"]] }));
  const url = (m) => `/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/falta`;
  for (const m of missoes) assert.equal((await e.n.post(url(m))).status, 200);
  return { ...e, u, a, missoes, url };
}
test("dois gestores e a equipe desfazem juntos: uma cobrança, um aviso, as outras são recusadas", async () => {
  const c = await cena(), [m] = c.missoes, eq = await novaEquipe(), g = await novoGestor(c.empresa, "dono"), { id } = await M.Participacao.findOne({ where: { missaoId: m.id } });
  const r = await Promise.all([c.n.delete(c.url(m)), g.n.delete(c.url(m)), c.n.delete(c.url(m)), desfazerFaltaPelaEquipe(eq.conta, id, { motivo: MOTIVO }).then(() => ({ status: 200 }), (e) => ({ status: e.statusCode, corpo: { error: e.code } }))]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 422, 422, 422]); assert.ok(r.filter((x) => x.status === 422).every((x) => x.corpo.error === "situacao"));
  assert.equal(await conta("Falta desfeita"), 1); assert.equal(Number(await M.Movimento.sum("centavos", { where: { unidadeId: c.u.id } })), 0);
  assert.equal(await M.Auditoria.count({ where: { acao: ["falta.desfazer", "falta.desfazer.equipe"] } }), 1);
});
test("as três faltas da pessoa desfeitas ao mesmo tempo não deixam suspensão nem saldo errado", async () => {
  const c = await cena(3); const r = await Promise.all(c.missoes.map((m) => c.n.delete(c.url(m)))); assert.ok(r.every((x) => x.status === 200), JSON.stringify(r.map((x) => x.corpo.error)));
  assert.equal(await M.Suspensao.count({ where: { encerradaEm: null } }), 0); assert.equal(Number(await M.Movimento.sum("centavos", { where: { unidadeId: c.u.id } })), 0);
});
test("desfazer enquanto a tarefa derruba as reservas: ou a reserva fica, ou a pessoa lê que ela caiu", async () => {
  for (let i = 0; i < 8; i++) {
    await limpar(); const c = await cena(), [m] = c.missoes; const depois = await novaMissao({ empresa: c.empresa, unidade: c.u, emHoras: 30, pessoas: [[c.a.conta, "reservada"]] });
    const [r] = await Promise.all([c.n.delete(c.url(m)), derrubarReservas()]); assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const caiu = (await M.Participacao.findOne({ where: { missaoId: depois.id } })).situacao === "perdeu", { texto } = await M.Evento.findOne({ where: { titulo: "A loja desfez a falta" } });
    assert.equal(/caiu com a falta/.test(texto), caiu, texto);
  }
});
