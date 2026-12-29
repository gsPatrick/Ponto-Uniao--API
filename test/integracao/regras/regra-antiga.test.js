/** O que nasceu na regra X continua na X depois da troca para Y. Aqui ficam as linhas do contrato que não tinham teste próprio (Maturacao/14-regras-versionadas.md). */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { suspender } from "../../apoio/regras.js";
import { pendenciasAutonomo } from "../../../src/features/avisos/avisos-pendencias-autonomo.service.js";
import { bloquearAtrasadas } from "../../../src/features/faturas/bloqueio.service.js";
import { fecharUltima } from "../../../src/features/faturas/fechar-faturas.service.js";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { avisarFim } from "../../../src/features/tarefas/fim-da-missao.service.js";
import { avisarVagasPerto } from "../../../src/features/tarefas/vagas-perto.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

const H = 36e5, MIN = 6e4, BASE = "/v1/empresa/missoes", MISSAO = "/v1/autonomo/missoes", AGIR = "/v1/missoes";
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const cena = async () => { const e = await novaEmpresa(); return { ...e, unidade: e.unidades[0] }; };
const horasDe = (s) => Math.round((s.fimEm - s.inicioEm) / H);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };

test("suspensão em andamento: a data de fim não muda com a troca, para mais nem para menos", async () => {
  const c = await cena(), a = await novoAutonomo(), s = await suspender(c, a), fim = s.fimEm.getTime(); assert.equal(horasDe(s), 24);
  const futura = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: 48 }), reservar = () => a.n.post(`${AGIR}/${futura.id}/reserva`);
  for (const dias of [[9, 9], [1]]) { await trocarRegras({ SUSPENSAO_DIAS: dias, FALTAS_JANELA_DIAS: 5 }); assert.equal((await M.Suspensao.findByPk(s.id)).fimEm.getTime(), fim); assert.equal((await reservar()).corpo.error, "suspensa"); }
  adiantar(24 * H + MIN); ok(await reservar(), 201);
  const b = await novoAutonomo(); await trocarRegras({ SUSPENSAO_DIAS: [9, 9] }); assert.equal(horasDe(await suspender(c, b)), 216, "a falta de reserva nova segue a nova");
});
test("janela das faltas: a segunda falta conta pela regra da reserva", async () => {
  const c = await cena(), [a, b] = [await novoAutonomo(), await novoAutonomo()];
  const antiga = async (x) => { const em = new Date(agora() - 20 * 24 * H); await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -20 * 24, pessoas: [[x.conta, "falta", { faltaEm: em }]] }); };
  await antiga(a); await antiga(b);
  const reservada = (x) => novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -1, pessoas: [[x.conta, "confirmada"]] });
  const mx = await reservada(a); await trocarRegras({ FALTAS_JANELA_DIAS: 10 }); const my = await reservada(b);
  assert.deepEqual([horasDe(await suspender(c, a, mx)), horasDe(await suspender(c, b, my))], [72, 24]);
});
test("antecipação pedida: taxa, valor e prazo ficam; a seguinte, da mesma pessoa, segue a nova", async () => {
  const c = await cena(), a = await novoAutonomo();
  const pedir = async (emHoras) => {
    const m = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras, pessoas: [[a.conta, "presente"]] });
    await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: c.conta.id, acao: "horas" }, t));
    return ok(await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] }), 201);
  };
  const x = await pedir(-30), foto = async (id) => { const r = await M.Repasse.findByPk(id); return [Number(r.centavos), Number(r.taxaCentavos), r.previstoEm.getTime(), r.regraVersao]; }, antes = await foto(x.id);
  assert.deepEqual([antes[0], antes[1], antes[3]], [7840, 160, 1]);
  const v = await trocarRegras({ TAXA_ANTECIPACAO_PCT: 5, ANTECIPACAO_ATE_H: 9, ANTECIPACAO_DIAS_UTEIS: 4 });
  assert.deepEqual(await foto(x.id), antes); const y = await foto((await pedir(-60)).id);
  assert.deepEqual([y[0], y[1], y[3]], [7600, 400, v]); assert.ok(y[2] > antes[2]); assert.match(new Date(y[2]).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" }), /^09:00/);
});
/** Os 30 minutos estavam escritos à mão em cinco arquivos. 25/12/2026. */
test("saída depois do fim: cada missão segue o prazo de quando foi publicada, em todos os lugares", async () => {
  const c = await cena(), [a, b] = [await novoAutonomo(), await novoAutonomo()];
  const acabouHa45 = (x) => novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -4.75, pessoas: [[x.conta, "presente", { entradaEm: new Date(agora() - 4.75 * H) }]] });
  const mx = await acabouHa45(a); await trocarRegras({ SAIDA_ATE_MIN: 60 }); const my = await acabouHa45(b);
  assert.deepEqual([ok(await a.n.get(`${MISSAO}/${mx.id}`)).rules.CHECKOUT_UNTIL, ok(await c.n.get(`${BASE}/${my.id}`)).rules.CHECKOUT_UNTIL], [0.5, 1]);
  assert.deepEqual(ok(await c.n.get(`${BASE}?aba=conferir`)).itens.map((m) => m.id), [mx.id], "a loja só confere a que passou do prazo dela");
  const problema = async (x) => (await pendenciasAutonomo(x.conta, {})).filter((p) => p.kind === "responder").length; assert.deepEqual([await problema(a), await problema(b)], [1, 0]);
  await avisarFim(); assert.deepEqual((await M.Evento.findAll({ where: { tipo: "responder" } })).map((e) => e.contaId), [a.conta.id]);
  const sair = async (x, m) => { const r = ok(await x.n.post(`${AGIR}/${m.id}/saida`, { code: "123456" })); return (r.mission ?? r).people.find((p) => p.id === "voce").status; };
  assert.deepEqual([await sair(a, mx), await sair(b, my)], ["analise", "finalizada"]);
});
test("aviso de missão perto: a distância é a da regra de agora", async () => {
  const c = await cena(), a = await novoAutonomo({ latitude: -23.55, longitude: -46.63 }); await a.conta.update({ preferencias: { perto: true } });
  await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: 30, latitude: -23.65, longitude: -46.63 }); // uns 11 km
  await trocarRegras({ PERTO_KM: 5 }); assert.equal(await avisarVagasPerto(), 0); await trocarRegras({ PERTO_KM: 20 }); assert.equal(await avisarVagasPerto(), 1);
});
/** O painel dizia "só para as faturas fechadas depois", mas os dias até bloquear mudavam também nas antigas. 25/12/2026. */
test("fatura fechada: vencimento e dias até bloquear são os de quando ela fechou", async () => {
  await trocarRegras({ FATURA_LIGADA: true }); const lojas = [await cena(), await cena()], a = await novoAutonomo(), D = 24 * H;
  const fechada = async (c) => {
    const m = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -30, pessoas: [[a.conta, "presente"]] });
    await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: c.conta.id, acao: "horas" }, t)); await fecharUltima(c.empresa.id); return M.Fatura.findOne({ where: { empresaId: c.empresa.id } });
  };
  const fx = await fechada(lojas[0]), v = await trocarRegras({ FATURA_VENCE_DIA: 10, FATURA_BLOQUEIA_DIAS: 40 }), fy = await fechada(lojas[1]);
  assert.deepEqual([fx.vencimento.slice(8), fx.regraVersao, fy.vencimento.slice(8), fy.regraVersao], ["28", v - 1, "10", v]);
  const situacoes = async () => { await bloquearAtrasadas(); return Promise.all(lojas.map(async (c) => (await c.empresa.reload()).situacao)); };
  adiantar(Date.parse(`${fx.vencimento}T15:00Z`) - Date.now() + 6 * D); assert.deepEqual(await situacoes(), ["bloqueada", "ativa"], "a antiga bloqueia com 5 dias; a nova espera 40");
  adiantar(Date.parse(`${fy.vencimento}T15:00Z`) - Date.now() + 41 * D); assert.deepEqual(await situacoes(), ["bloqueada", "bloqueada"]);
});

test("28/12/2026: suspensa por falta não antecipa, se a regra da reserva dizia isso; quem reservou antes dela antecipa, e o aviso diz que o Pix da semana sai", async () => {
  const c = await cena(), [velha, nova] = [await novoAutonomo(), await novoAutonomo()], H1 = 60 * 60e3;
  const ganhar = async (a) => { const m = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -30, pessoas: [[a.conta, "presente"]] }); await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: c.conta.id, acao: "horas" }, t)); return m.id; };
  const suspensa = (a, regraVersao, motivo = "falta") => M.Suspensao.create({ contaId: a.conta.id, desde: "2026-01-01", ate: "2099-01-01", inicioEm: new Date(agora() - H1), fimEm: new Date(agora().getTime() + 24 * H1), motivo, regraVersao });
  const antes = 1, depois = await trocarRegras({ SUSPENSAO_SEM_ANTECIPAR: true });
  const [mv, mn] = [await ganhar(velha), await ganhar(nova)]; await suspensa(velha, antes); const s = await suspensa(nova, depois);
  ok(await velha.n.post("/v1/autonomo/antecipacoes", { missoes: [mv] }), 201);
  const r = await nova.n.post("/v1/autonomo/antecipacoes", { missoes: [mn] }); assert.deepEqual([r.status, r.corpo.error], [422, "suspensa"]); assert.match(r.corpo.message, /Pix da semana sai normalmente/);
  await s.update({ motivo: "sem-confirmar" }); ok(await nova.n.post("/v1/autonomo/antecipacoes", { missoes: [mn] }), 201);
});
