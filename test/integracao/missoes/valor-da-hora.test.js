/** Quem decide o valor da hora: fixo, mínimo e sugerido, com piso, teto e adicional por cima. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regrasAgora } from "../../../src/features/regras/regras.service.js";
import { lancar, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa as criarEmpresa, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", MODELOS = "/v1/empresa/modelos";
const daqui = (n) => somarDias(diaEm(agora()), n);
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [daqui(3)], start: 8, hours: 4, seats: 2, ...extra });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error, campo) => { assert.deepEqual([r.status, r.corpo.error, r.corpo.campo], [status, error, campo], JSON.stringify(r.corpo)); return r.corpo; };
async function loja() {
  const e = await criarEmpresa({ modo: "saldo" }), [u] = e.unidades;
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e8, texto: "Pix", chave: randomUUID() }, t));
  return { ...e, u };
}
const tabela = async (id, mudar) => ({ FUNCOES: (await regrasAgora()).valores.FUNCOES.map((f) => (f.id === id ? { ...f, ...mudar } : f)) });

test("fixo é o padrão: vale a tabela, e o valor que a tela mandar é ignorado", async () => {
  const e = await loja(), antes = await saldoDe(e.u.id);
  const p = ok(await e.n.post(`${BASE}/previa`, pedido(e.u, { rate: 35 })));
  assert.deepEqual([p.rate, p.total, p.errors.valor, p.pay], [20, 176, undefined, { rate: 20, kind: "fixo", table: 20, min: null, max: null }]);
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(e.u, { rate: 35 })), 201);
  const m = await M.Missao.findByPk(id);
  assert.deepEqual([m.valorHoraCentavos, m.valorBaseCentavos, antes - await saldoDe(e.u.id)], [2000, 2000, 17600]);
});
test("mínimo: um centavo abaixo é recusado, igual e acima passam, e o teto fecha", async () => {
  const e = await loja(); await trocarRegras({ VALOR_HORA_TIPO: "minimo", VALOR_HORA_TETO: 30 });
  const r = nega(await e.n.post(BASE, pedido(e.u, { rate: 19.99 })), 422, "valor-da-hora", "rate");
  assert.equal(r.message, "O valor mínimo desta função é R$\u00a020,00 por hora."); assert.deepEqual(r.pay, { rate: 20, kind: "minimo", table: 20, min: 20, max: 30 });
  for (const [rate, centavos] of [[20, 2000], [20.01, 2001], [30, 3000], [undefined, 2000]]) {
    const { ids: [id] } = ok(await e.n.post(BASE, pedido(e.u, { rate, seats: 1 })), 201);
    assert.equal((await M.Missao.findByPk(id)).valorHoraCentavos, centavos);
  }
  nega(await e.n.post(BASE, pedido(e.u, { rate: 30.01 })), 422, "valor-da-hora", "rate");
  assert.equal(ok(await e.n.post(`${BASE}/previa`, pedido(e.u, { rate: 19.99 }))).errors.valor, r.message);
  assert.equal(await M.Missao.count(), 4);
});
test("sugerido: entre o piso e o teto; sem nenhum dos dois, vai de R$ 1 a R$ 1.000", async () => {
  const e = await loja(); await trocarRegras({ VALOR_HORA_TIPO: "sugerido" });
  for (const rate of [1, 1000]) ok(await e.n.post(BASE, pedido(e.u, { rate, seats: 1 })), 201);
  for (const rate of [0.99, 1000.01, 15.555]) nega(await e.n.post(BASE, pedido(e.u, { rate })), 400, "dado-invalido", "rate");
  await trocarRegras({ VALOR_HORA_PISO: 15, VALOR_HORA_TETO: 25.5 });
  for (const rate of [14.99, 25.51]) nega(await e.n.post(BASE, pedido(e.u, { rate })), 422, "valor-da-hora", "rate");
  for (const rate of [15, 25.5]) ok(await e.n.post(BASE, pedido(e.u, { rate, seats: 1 })), 201);
});
test("adicional soma por cima do valor escolhido, e tudo segue o valor real: taxa, saldo, planilha e a ordem por valor", async () => {
  const e = await loja(), a = await novoAutonomo(); await trocarRegras({ VALOR_HORA_TIPO: "minimo", VALOR_HORA_TETO: 30 });
  const antes = await saldoDe(e.u.id), corpo = pedido(e.u, { rate: 30, bonus: 50, seats: 1 }); // o teto é antes do adicional
  const p = ok(await e.n.post(`${BASE}/previa`, corpo)); assert.deepEqual([p.rate, p.value, p.fee, p.total], [45, 180, 18, 198]);
  const { ids: [id] } = ok(await e.n.post(BASE, { ...corpo, total: p.total, ruleVersion: p.ruleVersion }), 201);
  ok(await e.n.post(BASE, pedido(e.u, { start: 14, seats: 1 })), 201);
  assert.equal(antes - await saldoDe(e.u.id), 19800 + 8800);
  const loja1 = ok(await e.n.get(`${BASE}/${id}`)); assert.deepEqual([loja1.rate, loja1.baseRate, loja1.rateKind, loja1.bonus, loja1.taxa], [45, 30, "minimo", 50, 10]);
  const lista = ok(await a.n.get("/v1/autonomo/missoes?ordem=valor")).itens; assert.deepEqual([lista[0].id, lista[0].rate, lista.length], [id, 45, 2]);
  assert.ok(!("baseRate" in lista[0]) && !("rateKind" in lista[0]) && !("taxa" in lista[0]));
  const m = await M.Missao.findByPk(id); await m.update({ dia: daqui(-1), inicioEm: new Date(agora() - 24 * 36e5), fimEm: new Date(agora() - 20 * 36e5) });
  await M.Participacao.create({ missaoId: id, contaId: a.conta.id, situacao: "finalizada", horasOkEm: agora(), valorCentavos: 18000 });
  const folha = await e.n.get("/v1/empresa/missoes.csv"); assert.match(String(ok(folha)), /45,00";"50%";"180,00/); assert.match(String(ok(folha)), /18,00";"198,00/);
});
test("a missão publicada fica com o valor e o tipo dela; a tela aberta vê o valor novo e confirma de novo", async () => {
  const e = await loja(); await trocarRegras({ VALOR_HORA_TIPO: "sugerido" });
  const corpo = pedido(e.u, { rate: 18 }), vista = ok(await e.n.post(`${BASE}/previa`, corpo));
  const { ids: [velha] } = ok(await e.n.post(BASE, { ...corpo, total: vista.total, ruleVersion: vista.ruleVersion }), 201);
  const y = await trocarRegras({ VALOR_HORA_TIPO: "minimo" });
  const r = nega(await e.n.post(BASE, { ...corpo, total: vista.total, ruleVersion: vista.ruleVersion }), 409, "regra-mudou", "total");
  assert.deepEqual([r.ruleVersion, r.rate, r.total, r.pay.kind, r.pay.min], [y, 20, 176, "minimo", 20]);
  ok(await e.n.post(BASE, { ...corpo, rate: r.pay.rate, total: r.total, ruleVersion: r.ruleVersion }), 201);
  // Lugar a mais na antiga: 18 por hora, e não 20.
  const antes = await saldoDe(e.u.id); const m = ok(await e.n.patch(`${BASE}/${velha}`, { seats: 3 }));
  assert.deepEqual([antes - await saldoDe(e.u.id), m.rate, m.rateKind, m.ruleVersion], [7920, 18, "sugerido", vista.ruleVersion]);
});
test("regra trocada que ainda aceita o valor da empresa não pede para confirmar", async () => {
  const e = await loja(); await trocarRegras({ VALOR_HORA_TIPO: "minimo" });
  const corpo = pedido(e.u, { rate: 25 }), vista = ok(await e.n.post(`${BASE}/previa`, corpo));
  await trocarRegras(await tabela("caixa", { centavos: 2200 }));
  const { ids: [id] } = ok(await e.n.post(BASE, { ...corpo, total: vista.total, ruleVersion: vista.ruleVersion }), 201);
  assert.equal((await M.Missao.findByPk(id)).valorHoraCentavos, 2500);
});
test("modelo e repetir a última usam a regra de agora e dizem se o valor mudou", async () => {
  const e = await loja(); await trocarRegras({ VALOR_HORA_TIPO: "sugerido" });
  const { days, ...forma } = pedido(e.u);
  const meu = ok(await e.n.post(MODELOS, { ...forma, rate: 18 }), 201), padrao = ok(await e.n.post(MODELOS, forma), 201);
  assert.equal(ok(await e.n.post(MODELOS, { ...forma, rate: 20 }), 201).id, padrao.id); // 20 é o da tabela: o mesmo modelo
  assert.deepEqual([meu.rate, meu.pay.changed, padrao.rate, padrao.pay.rate, padrao.pay.note], [18, false, undefined, 20, ""]);
  ok(await e.n.post(BASE, pedido(e.u, { rate: 18, bonus: 20 })), 201);
  await trocarRegras({ VALOR_HORA_TIPO: "minimo", ...await tabela("caixa", { centavos: 2100 }) });
  const r = ok(await e.n.get(MODELOS)), achar = (id) => r.itens.find((m) => m.id === id).pay;
  for (const pay of [achar(meu.id), r.ultima.pay]) assert.deepEqual([pay.rate, pay.was, pay.changed, pay.note], [21, 18, true, "O valor da hora mudou de R$\u00a018,00 para R$\u00a021,00."]);
  assert.deepEqual([achar(padrao.id).rate, achar(padrao.id).was, r.ultima.rate, r.ultima.bonus], [21, 20, 18, 20]);
  await trocarRegras(await tabela("caixa", { ativa: false }));
  assert.equal(ok(await e.n.get(MODELOS)).ultima.pay, null);
});
