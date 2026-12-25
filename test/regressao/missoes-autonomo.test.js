/** Erros que já aconteceram nas missões do autônomo e não podem voltar. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { tirarSemConfirmacao } from "../../src/features/tarefas/sem-confirmacao.service.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { passaDasSeguidas } from "../../src/utils/seguidas.js";
import { diaEm, instante, momentoEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos, novaEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

const { Participacao, Suspensao } = modelos;
const H = 36e5, M = "/v1/missoes", L = "/v1/autonomo/missoes";
before(subir); after(descer);
beforeEach(async () => { await limpar(); adiantar(instante(diaEm(agora()), 720) - agora()); });
const cena = async () => { const e = await novaEmpresa(); return { empresa: e.empresa, unidade: e.unidades[0], dono: e.n, a: await novoAutonomo() }; };

// 25/12/2026. Desfazer a falta respondia erro 500: ao encerrar a suspensão, o modelo refazia as datas sem ter o dia do começo.
test("a loja desfaz a falta e a pessoa volta a reservar na hora", async () => {
  const c = await cena(), m = await novaMissao({ ...c, emHoras: -1, pessoas: [[c.a.conta, "confirmada"]] }), futura = await novaMissao({ ...c, emHoras: 26 }), falta = `/v1/empresa/missoes/${m.id}/pessoas/${c.a.conta.id}/falta`;
  assert.equal((await c.dono.post(falta)).status, 200); assert.equal((await c.a.n.post(`${M}/${futura.id}/reserva`)).corpo.error, "suspensa");
  const r = await c.dono.delete(falta); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.equal((await c.a.n.post(`${M}/${futura.id}/reserva`)).status, 201);
});
// 25/12/2026. O limite 0, que desliga a regra, barrava toda reserva: uma missão já passava de zero.
test("com o limite de missões seguidas desligado, ninguém é barrado", () => {
  assert.equal(passaDasSeguidas([], { dia: "2027-01-10", inicioMin: 600, duracaoMin: 240 }, { max: 0, pausaDias: 1 }), null);
});
// 25/12/2026. A suspensão valia por dia de calendário: a falta das 13h de hoje liberava à meia-noite, e não 24 horas depois.
test("a suspensão de 24 horas termina 24 horas depois, e não na virada do dia", async () => {
  const c = await cena(), m = await novaMissao({ ...c, emHoras: -1, pessoas: [[c.a.conta, "confirmada"]] }), futura = await novaMissao({ ...c, emHoras: 70 });
  await c.dono.post(`/v1/empresa/missoes/${m.id}/pessoas/${c.a.conta.id}/falta`); const { fimEm } = await Suspensao.findOne();
  adiantar(fimEm - agora() - 60_000); assert.equal((await c.a.n.post(`${M}/${futura.id}/reserva`)).corpo.error, "suspensa", "um minuto antes");
  adiantar(61_000); assert.equal((await c.a.n.post(`${M}/${futura.id}/reserva`)).status, 201);
});
// 25/12/2026. O prazo para confirmar vinha da regra de hoje: trocar a regra tirava o lugar de quem ainda estava no prazo que aceitou.
test("trocar o prazo de confirmar não tira o lugar de quem já reservou", async () => {
  const c = await cena(), m = await novaMissao({ ...c, emHoras: 5, pessoas: [[c.a.conta, "reservada"]] });
  await trocarRegras({ CONFIRMA_ATE_H: 6 }); await tirarSemConfirmacao(); assert.equal((await Participacao.findOne({ where: { missaoId: m.id } })).situacao, "reservada");
});
// 25/12/2026. A pessoa informava uma saída que ainda não tinha acontecido, e as horas eram aceitas.
test("horário de saída que ainda não chegou é recusado", async () => {
  const c = await cena(), m = await novaMissao({ ...c, emHoras: -1, horas: 4, pessoas: [[c.a.conta, "presente", { entradaEm: new Date(agora() - H) }]] });
  const hora = (h) => momentoEm(new Date(+m.inicioEm + h * H), m.fuso).slice(11);
  const r = await c.a.n.post(`${M}/${m.id}/horarios`, { from: hora(0), to: hora(3), reason: "esqueci", text: "" }); assert.deepEqual([r.status, r.corpo.message], [400, "Esse horário de saída ainda não chegou."]);
});
// 25/12/2026. A missão que batia com outra já reservada aparecia como disponível, e só recusava no toque.
test("missão no horário de outra já reservada não aparece como disponível", async () => {
  const c = await cena(); await novaMissao({ ...c, emHoras: 26, pessoas: [[c.a.conta, "reservada"]] }); const choca = await novaMissao({ ...c, emHoras: 27 }), livre = await novaMissao({ ...c, emHoras: 32 });
  const ids = (await c.a.n.get(L)).corpo.itens.map((m) => m.id); assert(!ids.includes(choca.id)); assert(ids.includes(livre.id));
});
