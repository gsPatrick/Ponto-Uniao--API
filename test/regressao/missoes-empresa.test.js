/** Erros que já aconteceram nas missões da empresa e não podem voltar. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regrasAgora } from "../../src/features/regras/regras.service.js";
import { lancar, saldoDe } from "../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa as criarEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes";
const daqui = (n) => somarDias(diaEm(agora()), n);
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [daqui(3)], start: 8, hours: 4, seats: 2, ...extra });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo));
/** Empresa que paga antes, com este saldo em cada unidade. */
const novaEmpresa = async ({ saldo = 1e8, ...campos } = {}) => {
  const e = await criarEmpresa({ modo: "saldo", ...campos });
  for (const u of saldo ? e.unidades : []) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: saldo, texto: "Pix", chave: randomUUID() }, t));
  return e;
};
/** Publica outra versão das regras, como o painel faria. */
const novaRegra = async (mudar) => trocarRegras(mudar((await regrasAgora()).valores));

// 25/12/2026. Com o limite de missões seguidas desligado (0), a prévia dizia que ninguém podia reservar: qualquer pessoa já passava de zero.
test("com o limite de missões seguidas desligado, a prévia conta todo mundo que já trabalhou na loja", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo();
  for (const n of [1, 2, 3, 4]) await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -24 * n, pessoas: [[a.conta, "finalizada"]] });
  await novaRegra(() => ({ SEGUIDAS_MAX: 0 }));
  const r = ok(await e.n.post(`${BASE}/previa`, pedido(u, { days: [daqui(1)] })));
  assert.deepEqual([r.known, r.fits, r.resting], [1, 1, 0]);
});
// 25/12/2026. O texto dizia sempre "30 minutos", mesmo com outra regra na missão.
test("a loja que libera a entrada cedo demais lê o prazo da missão, e não um número fixo", async () => {
  await novaRegra(() => ({ ENTRADA_ANTES_MIN: 45 }));
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo();
  const m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: 3, pessoas: [[a.conta, "confirmada"]] });
  const r = await e.n.post(`${BASE}/${m.id}/pessoas/${a.conta.id}/entrada`);
  nega(r, 422, "fora-da-hora"); assert.match(r.corpo.message, /45 minutos/);
});
// 25/12/2026. Devolver o lugar sem a taxa deixava 10% do valor preso a cada cancelamento.
test("cancelar depois de publicar devolve a taxa junto, e o saldo volta ao que era", async () => {
  const e = await novaEmpresa({ saldo: 100_000 }), [u] = e.unidades;
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(u, { hours: 1.5, seats: 3 })), 201);
  ok(await e.n.patch(`${BASE}/${id}`, { seats: 1 })); ok(await e.n.patch(`${BASE}/${id}`, { seats: 2 })); ok(await e.n.delete(`${BASE}/${id}`));
  assert.equal(await saldoDe(u.id), 100_000);
});
