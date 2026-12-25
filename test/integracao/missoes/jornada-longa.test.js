/** Missão de 18 horas: a equipe sobe o máximo no painel, e a virada do dia, o conflito, as seguidas e a conta das horas continuam certos. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { lancar, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, instante, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

const H = 36e5, BASE = "/v1/empresa/missoes", REGRAS = "/v1/equipe/regras";
const AVISO = "Confirme com o advogado antes de usar jornadas longas.";
before(subir); after(descer);
beforeEach(async () => { await limpar(); adiantar(instante(diaEm(agora()), 720) - agora()); });
const daqui = (n) => somarDias(diaEm(agora()), n);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [daqui(3)], start: 14, hours: 18, seats: 1, ...extra });

test("duração máxima: vai até 24 horas, e a prévia avisa acima de 8", async () => {
  const { n } = await novaEquipe(), previa = (valores) => n.post(`${REGRAS}/previa`, { valores });
  assert.deepEqual(ok(await previa({ HORAS_MAX: 24 })).avisos, [AVISO]);
  assert.deepEqual(ok(await previa({ HORAS_MAX: 8.5 })).avisos, [AVISO]);
  assert.deepEqual(ok(await previa({ HORAS_MAX: 6 })).avisos, []);
  assert.deepEqual(ok(await previa({ EXTRA_MAX_H: 3 })).avisos, [], "a duração não mudou");
  for (const ruim of [{ HORAS_MAX: 24.5 }, { HORAS_MIN: 24.5 }, { HORAS_MIN: 9 }]) assert.equal((await previa(ruim)).status, 400);
});
test("18 horas: publica, cobra, vira o dia, conflita e fecha as horas", async () => {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades, a = await novoAutonomo();
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e7, texto: "Pix", chave: randomUUID() }, t));
  assert.equal((await e.n.post(BASE, pedido(u))).status, 400, "o máximo de hoje é 8");
  await trocarRegras({ HORAS_MAX: 18 });
  assert.equal((await e.n.post(BASE, pedido(u, { hours: 18.5 }))).status, 400);
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(u)), 201), m = await M.Missao.findByPk(id);
  assert.equal(await saldoDe(u.id), 1e7 - 18 * 2200);
  assert.deepEqual([diaEm(m.fimEm), m.fimEm - m.inicioEm], [daqui(4), 18 * H]);
  // A que virou a noite aparece nos dois dias da empresa.
  for (const dia of [daqui(3), daqui(4)]) assert.deepEqual(ok(await e.n.get(`${BASE}?dia=${dia}`)).itens.map((x) => x.id), [id], dia);
  assert.equal(ok(await e.n.get(`${BASE}?dia=${daqui(5)}`)).itens.length, 0);
  // Reservada: a das 7h do dia seguinte bate; a das 8h, quando esta acaba, não.
  ok(await a.n.post(`/v1/missoes/${id}/reserva`), 201);
  const outra = (hora) => novaMissao({ empresa: e.empresa, unidade: u, emHoras: (instante(daqui(4), hora * 60) - agora()) / H });
  const bate = await a.n.post(`/v1/missoes/${(await outra(7)).id}/reserva`);
  assert.equal(bate.status, 422); assert.match(JSON.stringify(bate.corpo), /14h às 8h do dia seguinte/);
  ok(await a.n.post(`/v1/missoes/${(await outra(8)).id}/reserva`), 201);
  // Terminou sem registro: a loja informa os horários, e 18 horas são pagas.
  adiantar(+m.fimEm + 2 * H - agora());
  ok(await e.n.post(`${BASE}/${id}/pessoas/${a.conta.id}/horas/informar`, { from: "14:00", to: "08:00" }));
  assert.equal((await M.Participacao.findOne({ where: { missaoId: id, contaId: a.conta.id } })).valorCentavos, 36000);
});
test("18 horas: ocupa dois dias na conta das seguidas", async () => {
  await trocarRegras({ HORAS_MAX: 18, SEGUIDAS_MAX: 1 });
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo();
  const em = (dia, hora, horas) => novaMissao({ empresa: e.empresa, unidade: u, emHoras: (instante(daqui(dia), hora * 60) - agora()) / H, horas });
  ok(await a.n.post(`/v1/missoes/${(await em(1, 14, 18)).id}/reserva`), 201);
  const nao = await a.n.post(`/v1/missoes/${(await em(3, 14, 4)).id}/reserva`);
  assert.deepEqual([nao.status, nao.corpo.error, nao.corpo.volta], [422, "seguidas", daqui(4)]);
  ok(await a.n.post(`/v1/missoes/${(await em(4, 14, 4)).id}/reserva`), 201);
});
