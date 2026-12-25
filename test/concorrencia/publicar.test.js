/** Publicações ao mesmo tempo: o saldo nunca passa do que existe, e uma troca de regra no meio não mistura as duas. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regrasAgora } from "../../src/features/regras/regras.service.js";
import { lancar, saldoDe } from "../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa as criarEmpresa, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes";
const daqui = (n) => somarDias(diaEm(agora()), n);
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [daqui(3)], start: 8, hours: 4, seats: 2, ...extra });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
/** Empresa que paga antes, com este saldo em cada unidade. */
const novaEmpresa = async ({ saldo = 1e8, ...campos } = {}) => {
  const e = await criarEmpresa({ modo: "saldo", ...campos });
  for (const u of saldo ? e.unidades : []) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: saldo, texto: "Pix", chave: randomUUID() }, t));
  return e;
};
/** Publica outra versão das regras, como o painel faria. */
const novaRegra = async (mudar) => trocarRegras(mudar((await regrasAgora()).valores));

const somaDoLivro = async (u) => Number(await M.Movimento.sum("centavos", { where: { unidadeId: u.id } }));

test("duas pessoas publicam contra o mesmo saldo: só passa o que o saldo cobre", async () => {
  const e = await novaEmpresa({ saldo: 17_600 }), [u] = e.unidades; // uma missão de 2 lugares, com a taxa
  const r = await Promise.all([e.n.post(BASE, pedido(u)), e.n.post(BASE, pedido(u, { start: 14 }))]);
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 422]); assert.equal(r.find((x) => x.status === 422).corpo.error, "saldo-insuficiente");
  assert.deepEqual([await saldoDe(u.id), await somaDoLivro(u), await M.Missao.count()], [0, 0, 1]);
});
test("dez publicações juntas, com saldo para três: três passam e o livro fecha", async () => {
  const e = await novaEmpresa({ saldo: 3 * 17_600 + 17_599 }), [u] = e.unidades;
  const r = await Promise.all(Array.from({ length: 10 }, (_, i) => e.n.post(BASE, pedido(u, { start: i }))));
  assert.equal(r.filter((x) => x.status === 201).length, 3); assert.ok(r.every((x) => [201, 422].includes(x.status)), JSON.stringify(r.map((x) => x.status)));
  assert.deepEqual([await saldoDe(u.id), await somaDoLivro(u), await M.Missao.count()], [17_599, 17_599, 3]);
});
test("publicar e aumentar os lugares de outra missão disputam o mesmo saldo", async () => {
  const e = await novaEmpresa({ saldo: 17_600 * 2 }), [u] = e.unidades;
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(u)), 201);
  const r = await Promise.all([e.n.post(BASE, pedido(u, { start: 14 })), e.n.patch(`${BASE}/${id}`, { seats: 4 })]);
  assert.equal(r.filter((x) => x.status < 300).length, 1); assert.deepEqual([await saldoDe(u.id), await somaDoLivro(u)], [0, 0]);
});
test("o mesmo pedido repetido pelo celular publica e cobra uma vez", async () => {
  const e = await novaEmpresa({ saldo: 1e6 }), [u] = e.unidades, chave = { "idempotency-key": randomUUID() }, corpo = pedido(u);
  await Promise.all(Array.from({ length: 4 }, () => e.n.post(BASE, corpo, chave)));
  ok(await e.n.post(BASE, corpo, chave), 201);
  assert.deepEqual([await M.Missao.count(), await saldoDe(u.id)], [1, 1e6 - 17_600]);
});
test("a regra troca no meio de várias publicações: cada missão segue inteira uma versão só", async () => {
  const e = await novaEmpresa({ saldo: 1e8 }), [u] = e.unidades;
  const [, ...r] = await Promise.all([novaRegra(() => ({ TAXA_MISSAO_PCT: 20, RESERVA_DIAS: 9 })), ...Array.from({ length: 8 }, (_, i) => e.n.post(BASE, pedido(u, { start: i })))]);
  r.forEach((x) => ok(x, 201));
  const missoes = await M.Missao.findAll(); let gasto = 0;
  for (const m of missoes) { assert.equal(m.taxaPct, m.regraVersao === 1 ? 10 : 20); gasto += m.regraVersao === 1 ? 17_600 : 19_200; }
  assert.equal(await saldoDe(u.id), 1e8 - gasto);
});
