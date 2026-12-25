/**
 * 25/12/2026. Três erros que só apareciam com a duração máxima perto de 24 horas, achados ao subir o limite no painel:
 * com a hora extra, "08:00 às 08:00" virava zero e 25 horas virava 1; quem chegava mais de 12 horas depois do início contava como da véspera;
 * e 24 horas exatas aparecia "8h às 8h". Causa: as contas usavam só o relógio, sem o dia.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { horario } from "../../src/features/participacao/missao-textos.service.js";
import { instantesDoRelato, minutosDoRelato } from "../../src/utils/relato.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm, instante, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

const H = 36e5, BASE = "/v1/empresa/missoes";
before(subir); after(descer);
beforeEach(async () => { await limpar(); adiantar(instante(diaEm(agora()), 480) - agora()); await trocarRegras({ HORAS_MAX: 24 }); }); // 8h
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error, campo) => assert.deepEqual([r.status, r.corpo.error, r.corpo.campo], [status, error, campo], JSON.stringify(r.corpo));
/** Começou às 8h de ontem ou antes e já acabou, sem registro da pessoa. */
async function cena({ horas, extra = 0, dias = 2, situacao = "presente" }) {
  const e = await novaEmpresa(), a = await novoAutonomo(), dia = somarDias(diaEm(agora()), -dias);
  const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: (instante(dia, 480) - agora()) / H, horas });
  const p = await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao, ...(situacao === "presente" && { entradaEm: m.inicioEm }), ...(extra && { extraMin: extra * 60, extraEstado: "aceita" }) });
  return { e, a, m, p, dia, loja: (acao, corpo) => e.n.post(`${BASE}/${m.id}/pessoas/${a.conta.id}/horas/${acao}`, corpo), valor: async () => (await p.reload()).valorCentavos };
}
test("24 horas com extra: 08:00 às 08:00 é um dia inteiro, e 25 horas pede o dia da saída em vez de virar 1", async () => {
  const c = await cena({ horas: 23.5, extra: 1.5 }), saiu = somarDias(c.dia, 1);
  nega(await c.loja("informar", { from: "08:00", to: "09:00" }), 422, "dia-da-saida", "outDay");
  nega(await c.loja("informar", { from: "08:00", to: "09:00", outDay: somarDias(c.dia, 3) }), 422, "horario", "to");
  ok(await c.loja("informar", { from: "08:00", to: "09:00", outDay: saiu })); assert.equal(await c.valor(), 25 * 2000);
  const d = await cena({ horas: 23.5, extra: 1 }); ok(await d.loja("informar", { from: "08:00", to: "08:00" })); assert.equal(await d.valor(), 24 * 2000);
  const curta = await cena({ horas: 23.5, extra: 1.5 }); ok(await curta.loja("informar", { from: "08:00", to: "09:00", outDay: curta.dia })); assert.equal(await curta.valor(), 2000);
});
test("a pessoa informa com o dia, a loja responde com outro, e aceitar paga o tempo certo", async () => {
  const c = await cena({ horas: 23.5, extra: 1.5 }), dia = somarDias(c.dia, 1), conta = `/v1/missoes/${c.m.id}/horarios`;
  nega(await c.a.n.post(conta, { from: "08:00", to: "09:00", reason: "esqueci" }), 422, "dia-da-saida", "outDay");
  ok(await c.a.n.post(conta, { from: "08:00", to: "09:00", outDay: dia, reason: "esqueci" }));
  const { acerto } = await c.p.reload(); assert.deepEqual([acerto.hours, acerto.outDay], [25, dia]);
  ok(await c.loja("propor", { to: "08:30", outDay: dia })); assert.deepEqual((({ hours, outDay }) => [hours, outDay])((await c.p.reload()).acerto.offer), [24.5, dia]);
  ok(await c.a.n.post(`${conta}/aceitar`)); assert.equal(await c.valor(), 24.5 * 2000);
});
test("quem chega 13 horas depois do início chegou atrasado, e não na véspera", async () => {
  const c = await cena({ horas: 18 }); ok(await c.loja("informar", { from: "21:00", to: "02:00" })); assert.equal(await c.valor(), 5 * 2000);
  assert.equal((await c.p.reload()).entradaEm - c.m.inicioEm, 13 * H);
  const m = { inicioEm: instante("2026-12-24", 0), inicioMin: 0, duracaoMin: 240, fuso: "America/Sao_Paulo", funcao: "caixa", regraVersao: 1 };
  assert.equal(minutosDoRelato(m, {}, { from: "23:50", to: "04:00" }), 240, "a de 4 horas continua: 23:50 é a noite anterior");
  assert.equal(instantesDoRelato({ ...m, duracaoMin: 1440 }, {}, { from: "23:10", to: "23:00" }).entrada - m.inicioEm, -50 * 6e4, "50 minutos antes de uma de 24 horas também é cedo");
});
test("24 horas exatas diz que termina no dia seguinte; as outras não mudam", () => {
  const de = (inicioMin, duracaoMin) => horario({ inicioMin, duracaoMin });
  assert.deepEqual([de(480, 1440), de(0, 1440), de(480, 240), de(1320, 360)], ["8h às 8h do dia seguinte", "0h às 0h do dia seguinte", "8h às 12h", "22h às 4h"]);
});
