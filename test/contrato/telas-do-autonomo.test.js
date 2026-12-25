/** O que as telas do autônomo precisam e a API ainda não dizia. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, momentoEm, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

const { Participacao, Suspensao } = modelos;
before(subir); after(descer); beforeEach(limpar);
const M = "/v1/missoes", B = "/v1/autonomo/base", S = "/v1/autonomo/suspensao", H = 36e5, motivo = "O atestado é de outro dia.";
const cena = async () => { const e = await novaEmpresa(); return { empresa: e.empresa, unidade: e.unidades[0], n: e.n, a: await novoAutonomo() }; };
const parte = (m, a) => Participacao.findOne({ where: { missaoId: m.id, contaId: a.conta.id } });
const eu = (r) => r.corpo.people.find((p) => p.id === "voce");
const hora = (m, h) => momentoEm(new Date(+m.inicioEm + h * H), m.fuso).slice(11);

test("justificativa recusada: o motivo fica na suspensão até a pessoa explicar de novo", async () => {
  const { empresa, unidade, a } = await cena(); const eq = await novaEquipe(); const hoje = diaEm(agora());
  const m = await novaMissao({ empresa, unidade, emHoras: -9, pessoas: [[a.conta, "falta"]] });
  const s = await Suspensao.create({ contaId: a.conta.id, participacaoId: (await parte(m, a)).id, desde: hoje, ate: somarDias(hoje, 3) });
  await a.n.put(`${S}/justificativa`, { reason: "saude", text: "Fui ao médico." });
  const r = await eq.n.post(`/v1/equipe/missoes/suspensoes/${s.id}/decisao`, { decisao: "negar", motivo }); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const denied = { reason: "saude", nome: "Problema de saúde", text: "Fui ao médico.", on: hoje, motivo, em: hoje };
  assert.deepEqual((await a.n.get(S)).corpo.pause.denied, denied); const { pause } = (await a.n.get(B)).corpo; assert.equal(pause.appeal, null); assert.deepEqual(pause.denied, denied);
  const nova = await a.n.put(`${S}/justificativa`, { reason: "erro", text: "Eu estava lá." }); assert.equal(nova.corpo.pause.appeal.reason, "erro"); assert(!("denied" in nova.corpo.pause));
});
test("acerto aberto pelo servidor avisa que dá para corrigir; o corrigido, não", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: -5, horas: 4, pessoas: [[a.conta, "presente", { entradaEm: new Date(agora() - 5 * H), manual: true }]] });
  const fora = await a.n.post(`${M}/${m.id}/saida`, { code: "000000" }, { "x-feito-em": new Date(agora() - H).toISOString() });
  assert.equal(fora.status, 200, JSON.stringify(fora.corpo)); assert.equal(eu(fora).issue.auto, true); assert.equal(eu(fora).issue.stage, "loja");
  const certo = await a.n.post(`${M}/${m.id}/horarios`, { from: hora(m, 0), to: hora(m, 3), reason: "esqueci", text: "" }); assert.equal(certo.status, 200, JSON.stringify(certo.corpo)); assert.equal(eu(certo).issue.hours, 3); assert(!("auto" in eu(certo).issue));
  assert.equal((await a.n.post(`${M}/${m.id}/horarios`, { from: hora(m, 0), to: hora(m, 3), reason: "esqueci", text: "" })).corpo.message, "Seus horários já foram enviados.");
});
test("saída no futuro não entra; a que já passou, sim", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: -2, horas: 4, pessoas: [[a.conta, "presente", { entradaEm: new Date(agora() - 2 * H) }]] });
  const manda = (h) => a.n.post(`${M}/${m.id}/horarios`, { from: hora(m, 0), to: hora(m, h), reason: "celular", text: "" });
  const r = await manda(3); assert.deepEqual([r.status, r.corpo.error, r.corpo.message, r.corpo.campo], [400, "dado-invalido", "Esse horário de saída ainda não chegou.", "to"]);
  assert.equal((await manda(1)).status, 200);
});
test("decisão da equipe com outro horário diz de quando até quando", async () => {
  const { empresa, unidade, a } = await cena(); const eq = await novaEquipe();
  const m = await novaMissao({ empresa, unidade, emHoras: -6, horas: 4, pessoas: [[a.conta, "analise"]] }); const p = await parte(m, a);
  await p.update({ acerto: { kind: "saida", from: hora(m, 0), to: hora(m, 4), hours: 4, reason: "esqueci", text: "", stage: "revisao", offer: { hours: 2, to: hora(m, 2) } } });
  const r = await eq.n.post(`/v1/equipe/missoes/horas/${p.id}/decisao`, { decisao: "outro", from: hora(m, 0), to: hora(m, 3), motivo }); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const { issue, status } = eu(await a.n.get(`/v1/autonomo/missoes/${m.id}`)); assert.equal(status, "finalizada"); assert.deepEqual(issue.decisao, { resultado: "outro", motivo, hours: 3, from: hora(m, 0), to: hora(m, 3) });
});
test("cada missão traz o instante do começo, e a base diz se o CEP foi localizado", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: 20 });
  const antes = (await a.n.get(B)).corpo; assert.equal(antes.missions[0].startsAt, m.inicioEm.toISOString()); assert.equal(antes.settings.cepLocalizado, false); assert.equal(antes.missions[0].km, null);
  await a.autonomo.update({ latitude: -23.55, longitude: -46.63 }); assert.equal((await a.n.get(B)).corpo.settings.cepLocalizado, true);
});
/** O que é recebido e o que está a caminho têm sempre estes nomes, também na conta nova. */
test("dinheiro recebido e a caminho vêm separados nas quatro telas de Ganhos", async () => {
  const a = await novoAutonomo(), ver = async (r) => (await a.n.get(`/v1/autonomo/${r}`)).corpo, zero = { total: 0, n: 0 };
  const [resumo, gastos, analise, extrato] = [await ver("ganhos"), await ver("gastos"), await ver("ganhos/analise"), await ver("ganhos/extrato")];
  assert.deepEqual([resumo.received, resumo.sending], [zero, zero]); assert.deepEqual([gastos.recebido, gastos.aCaminho], [0, zero]);
  assert.deepEqual([analise.total, analise.aCaminho], [0, zero]); assert.deepEqual([extrato.soma, extrato.total, extrato.aCaminho], [0, 0, zero]);
});
