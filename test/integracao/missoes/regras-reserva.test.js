import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { maisPerto, impedimentos, vagasAbertas } from "../../../src/features/avisos/vaga-perto.service.js";
import { derrubarReservas } from "../../../src/features/tarefas/reservas-suspensas.service.js";
import { tirarSemConfirmacao } from "../../../src/features/tarefas/sem-confirmacao.service.js";
import { encerrarSuspensoes } from "../../../src/features/tarefas/vencidos.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { passaDasSeguidas } from "../../../src/utils/seguidas.js";
import { diaEm, instante, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

const { Evento, ListaPessoa, Missao, Participacao, Suspensao } = modelos;
const H = 36e5, L = "/v1/autonomo/missoes", M = "/v1/missoes", E = "/v1/empresa/missoes";
before(subir); after(descer);
/** Meio-dia de Brasília: os dias contados abaixo não dependem da hora em que o teste roda. */
beforeEach(async () => { await limpar(); adiantar(instante(diaEm(agora()), 720) - agora()); });
const cena = async (extra) => { const e = await novaEmpresa(extra); return { empresa: e.empresa, unidade: e.unidades[0], unidades: e.unidades, dono: e.n, a: await novoAutonomo() }; };
/** Uma missão às 14h, daqui a `dias`. */
const em = (c, dias, extra = {}) => novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: dias * 24 + 2, ...extra });
const reservar = (c, m) => c.a.n.post(`${M}/${m.id}/reserva`);
const parte = (m, a) => Participacao.findOne({ where: { missaoId: m.id, contaId: a.conta.id } });
const eu = (r) => r.corpo.people.find((p) => p.id === "voce");
const D = (n) => somarDias(diaEm(agora()), n);
const quando = (t) => { const d = new Date(t.getTime() - 3 * H).toISOString(); const min = d.slice(14, 16); return `${d.slice(8, 10)}/${d.slice(5, 7)}, às ${Number(d.slice(11, 13))}h${min === "00" ? "" : min}`; };

test("conta das seguidas: dia livre recomeça, emenda soma, madrugada ocupa o dia seguinte", () => {
  const m = (dia, inicioMin = 600, duracaoMin = 240) => ({ dia, inicioMin, duracaoMin }), regra = { max: 3, pausaDias: 1 };
  const passa = (dias, nova) => passaDasSeguidas(dias.map((d) => (typeof d === "string" ? m(d) : d)), typeof nova === "string" ? m(nova) : nova, regra);
  assert.equal(passa([], "2027-01-10"), null); assert.equal(passaDasSeguidas(["2027-01-10", "2027-01-11"].map((d) => m(d)), m("2027-01-12"), { max: 0, pausaDias: 1 }), null, "0 desliga");
  assert.equal(passa(["2027-01-10", "2027-01-11"], "2027-01-12"), null, "a terceira pode");
  assert.deepEqual(passa(["2027-01-10", "2027-01-11", "2027-01-12"], "2027-01-13"), { max: 3, volta: "2027-01-14" });
  assert.equal(passa(["2027-01-10", "2027-01-11", "2027-01-12"], "2027-01-14"), null, "um dia livre recomeça");
  assert.deepEqual(passa(["2027-01-10", "2027-01-11", "2027-01-13"], "2027-01-12"), { max: 3, volta: "2027-01-13" }, "emenda os dois lados; sem ela, o dia 13 continua livre para outra");
  assert.deepEqual(passa(["2027-01-10", "2027-01-10", "2027-01-10"].map((d, i) => m(d, i * 300)), "2027-01-10")?.max, 3, "conta missões, e não dias");
  assert.deepEqual(passa(["2027-01-10", "2027-01-11", m("2027-01-12", 1320, 240)], "2027-01-14"), { max: 3, volta: "2027-01-15" }, "terminou às 2h do dia 13: o dia 13 não ficou livre");
  assert.equal(passa(["2027-01-10", "2027-01-11", m("2027-01-12", 1200, 240)], "2027-01-14"), null, "terminou à meia-noite: o dia 13 ficou livre");
  assert.deepEqual(passa(["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-15", "2027-01-16", "2027-01-17"], "2027-01-13").volta, "2027-01-19", "não oferece um dia que emendaria com as de depois");
});
test("seguidas: três na mesma unidade, a quarta não; outra unidade e dia livre podem", async () => {
  const c = await cena({ unidades: ["Centro", "Sul"] }); const ms = []; for (let i = 1; i <= 5; i++) ms.push(await em(c, i));
  for (const m of ms.slice(0, 3)) assert.equal((await reservar(c, m)).status, 201);
  const nao = await reservar(c, ms[3]); assert.equal(nao.status, 422); assert.equal(nao.corpo.error, "seguidas"); assert.deepEqual([nao.corpo.max, nao.corpo.volta], [3, D(5)]);
  assert.equal(nao.corpo.message, `O limite é de 3 missões seguidas na mesma loja. Aqui, você pode ter missão de novo a partir de ${D(5).slice(8)}/${D(5).slice(5, 7)}.`);
  const d = (await c.a.n.get(`${L}/${ms[3].id}`)).corpo; assert.equal(d.podeReservar, false); assert.deepEqual(d.seguidas, { max: 3, scope: "unidade", back: D(5) });
  assert((await c.a.n.get(L)).corpo.itens.some((m) => m.id === ms[3].id), "continua na lista: a tela diz por quê");
  assert.equal((await reservar(c, await em({ ...c, unidade: c.unidades[1] }, 4))).status, 201, "outra unidade");
  assert.equal((await reservar(c, ms[4])).status, 201, "depois de um dia livre");
  assert.equal((await c.a.n.get(`${L}/${ms[4].id}`)).corpo.seguidas, null);
});
test("seguidas: feita conta; falta, cancelada pela loja e reserva cancelada não; emendar é barrado", async () => {
  const c = await cena(); const com = (dias, situacao, extra) => em(c, dias, { pessoas: [[c.a.conta, situacao]], ...extra });
  await com(-2, "finalizada"); await com(-1, "analise"); const hoje = await com(0, "falta"); const amanha = await em(c, 1);
  assert.equal((await reservar(c, amanha)).status, 201, "a falta não conta"); await c.a.n.delete(`${M}/${amanha.id}/reserva`);
  await hoje.update({ canceladaEm: agora() }); await parte(hoje, c.a).then((p) => p.update({ situacao: "presente" }));
  assert.equal((await reservar(c, amanha)).status, 201, "a cancelada não conta"); await c.a.n.delete(`${M}/${amanha.id}/reserva`);
  await hoje.update({ canceladaEm: null }); const r = await reservar(c, amanha); assert.equal(r.corpo.error, "seguidas"); assert.equal(r.corpo.volta, D(2));
  const e = await cena(); for (const n of [1, 2, 4]) assert.equal((await reservar(e, await em(e, n))).status, 201); // 4 vem depois de um dia livre
  assert.equal((await reservar(e, await em(e, 3))).corpo.error, "seguidas", "emendaria 1, 2, 3 e 4");
});
test("seguidas: reservas ao mesmo tempo não furam", async () => {
  const c = await cena(); const ms = []; for (const n of [1, 2, 3, 4]) ms.push(await em(c, n));
  const rs = await Promise.all(ms.map((m) => reservar(c, m)));
  assert.equal(rs.filter((r) => r.status === 201).length, 3); assert.deepEqual(rs.filter((r) => r.status !== 201).map((r) => r.corpo.error), ["seguidas"]);
});
test("janela: o quinto dia aparece e reserva, o sexto não; salva e link dizem quando abre", async () => {
  const c = await cena(); const [cinco, seis] = [await em(c, 5), await em(c, 6)];
  const ids = async () => (await c.a.n.get(L)).corpo; let l = await ids(); assert.deepEqual(l.itens.map((m) => m.id), [cinco.id]); assert.equal(l.total, 1); assert.deepEqual(Object.keys(l.porDia), [D(5)]);
  assert.deepEqual((await c.a.n.get("/v1/autonomo/base")).corpo.missions.map((m) => m.id), [cinco.id]);
  const r = await reservar(c, seis); assert.equal(r.status, 422); assert.equal(r.corpo.error, "fora-da-janela"); assert.equal(r.corpo.abre, D(1)); assert.equal(r.corpo.message, `Esta missão abre para reservar em ${D(1).slice(8)}/${D(1).slice(5, 7)}.`);
  assert.equal((await c.a.n.put(`/v1/autonomo/salvas/${seis.id}`)).status, 200);
  const salva = (await c.a.n.get("/v1/autonomo/salvas")).corpo.itens[0]; assert.deepEqual([salva.id, salva.opensOn], [seis.id, D(1)]);
  const d = (await c.a.n.get(`${L}/${seis.id}`)).corpo; assert.deepEqual([d.podeReservar, d.opensOn], [false, D(1)]);
  assert.equal((await reservar(c, cinco)).status, 201);
  adiantar(12 * H - 60_000); assert.equal((await reservar(c, seis)).corpo.error, "fora-da-janela", "23h59 ainda não");
  adiantar(2 * 60_000); assert.equal((await reservar(c, seis)).status, 201, "abre à meia-noite do lugar"); l = await ids(); assert.equal(l.total, 0);
});
test("janela: o dia é o do lugar, e o aviso de perto sai quando a missão abre", async () => {
  const c = await cena(); adiantar(11.5 * H); // 23h30 em Brasília, 21h30 no Acre
  const la = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: 24 * 5 + 1, fuso: "America/Rio_Branco" }); await la.update({ dia: D(6) });
  assert.equal((await reservar(c, la)).corpo.error, "fora-da-janela"); adiantar(H); assert.equal((await reservar(c, la)).corpo.error, "fora-da-janela", "no Acre ainda é o dia anterior"); adiantar(2 * H); assert.equal((await reservar(c, la)).status, 201);
  const m = await em(c, 6); await modelos.sequelize.query("UPDATE missoes SET criado_em = now() - interval '9 days' WHERE id = :id", { replacements: { id: m.id } });
  const vistas = async () => (await vagasAbertas(new Date(agora() - 24 * H))).map((v) => v.id);
  assert(!(await vistas()).includes(m.id)); adiantar(24 * H); assert((await vistas()).includes(m.id), "publicada há 9 dias, mas abriu hoje");
});
test("choque: some da lista, da base e do aviso; salva e link continuam, com o motivo", async () => {
  const c = await cena(); await c.a.autonomo.update({ latitude: -23.55, longitude: -46.63 }); const perto = { latitude: -23.55, longitude: -46.63 };
  const minha = await em(c, 1, { horas: 4 }), bate = await em(c, 1, { ...perto, emHoras: 29 }), colada = await em(c, 1, { ...perto, emHoras: 30 });
  assert.equal((await c.a.n.get(L)).corpo.total, 3); assert.equal((await reservar(c, minha)).status, 201);
  const ids = async (url) => (await c.a.n.get(url)).corpo.itens.map((m) => m.id); assert.deepEqual(await ids(L), [colada.id]); assert.equal((await c.a.n.get(L)).corpo.total, 1);
  assert(!(await c.a.n.get("/v1/autonomo/base")).corpo.missions.some((m) => m.id === bate.id));
  const fora = (await impedimentos([c.a.conta.id])).get(c.a.conta.id); assert(fora.has(bate.id)); assert(!fora.has(colada.id));
  assert.equal(maisPerto(await vagasAbertas(), { ...perto, cursos: [] }, {}, fora, 30).id, colada.id);
  await c.a.n.put(`/v1/autonomo/salvas/${bate.id}`); assert.deepEqual(await ids("/v1/autonomo/salvas"), [bate.id]); assert.equal((await c.a.n.get(`${L}/${bate.id}`)).corpo.choque.id, minha.id);
  await parte(minha, c.a).then((p) => p.update({ extraMin: 60, extraEstado: "aceita" })); assert.deepEqual(await ids(L), [], "a hora extra aceita conta");
  await c.a.n.delete(`${M}/${minha.id}/reserva`); assert.equal((await ids(L)).length, 3, "cancelou, volta tudo");
});
test("sem confirmar: perde o lugar, reabre, suspende 24 h exatas e não conta como falta", async () => {
  const c = await cena(); const m = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: 2.02, vagas: 1, pagaAntes: true, pessoas: [[c.a.conta, "reservada"]] }), outra = await em(c, 2, { pessoas: [[c.a.conta, "reservada"]] }), nova = await em(c, 3);
  await tirarSemConfirmacao(); assert.equal((await parte(m, c.a)).situacao, "reservada", "ainda dá tempo"); adiantar(0.05 * H);
  const antes = await saldoDe(c.unidade.id); await Promise.all([tirarSemConfirmacao(), tirarSemConfirmacao()]); await derrubarReservas();
  assert.equal((await parte(m, c.a)).situacao, "perdeu"); assert.equal((await parte(outra, c.a)).situacao, "reservada", "só a falta derruba as outras"); assert.equal(await saldoDe(c.unidade.id), antes, "o lugar continua pago e aberto");
  const [s, ...resto] = await Suspensao.findAll(); assert.equal(resto.length, 0); assert.equal(s.motivo, "sem-confirmar"); assert.equal(s.fimEm - s.inicioEm, 24 * H);
  const pause = (await c.a.n.get("/v1/autonomo/base")).corpo.pause; assert.deepEqual([pause.kind, pause.mission, pause.endsAt, pause.hours], ["sem-confirmar", m.id, s.fimEm.toISOString(), 24]);
  const r = await reservar(c, nova); assert.equal(r.corpo.error, "suspensa"); assert.equal(r.corpo.message, `Suas reservas estão suspensas até ${quando(s.fimEm)}.`); assert.equal(r.corpo.fim, s.fimEm.toISOString());
  const j = await c.a.n.put("/v1/autonomo/suspensao/justificativa", { reason: "saude" }); assert.equal(j.corpo.error, "so-falta");
  const avisos = await Evento.findAll({ where: { contaId: c.a.conta.id } }); assert.deepEqual(avisos.map((e) => e.titulo), ["Suas reservas estão suspensas"]); assert.match(avisos[0].texto, /o lugar foi liberado\. Não conta como falta\. Você volta a reservar em /);
  assert.deepEqual((await c.a.n.get("/v1/autonomo/reputacao")).corpo.presenca.faltas, 0);
  assert.equal((await (await novoAutonomo()).n.post(`${M}/${m.id}/reserva`)).status, 201, "o lugar reabriu");
  adiantar(s.fimEm - agora() - 2000); assert.equal((await reservar(c, nova)).corpo.error, "suspensa"); await encerrarSuspensoes(); assert.equal((await s.reload()).encerradaEm, null);
  adiantar(2001); assert.equal((await reservar(c, nova)).status, 201); await encerrarSuspensoes(); assert.equal((await s.reload()).encerradaMotivo, "prazo");
});
test("falta: 24 h, 72 h e 7 dias da hora da falta; depois de 30 dias recomeça", async () => {
  const c = await cena(); const horas = [];
  const faltar = async () => { const m = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -1, pessoas: [[c.a.conta, "confirmada"]] }); const r = await c.dono.post(`${E}/${m.id}/pessoas/${c.a.conta.id}/falta`); assert.equal(r.status, 200, JSON.stringify(r.corpo)); const s = await Suspensao.findOne({ where: { participacaoId: (await parte(m, c.a)).id } }); assert.equal(s.motivo, "falta"); assert(Math.abs(agora() - s.inicioEm) < 5000); return (s.fimEm - s.inicioEm) / H; };
  for (let i = 0; i < 4; i++) horas.push(await faltar()); assert.deepEqual(horas, [24, 72, 168, 168]);
  adiantar(30 * 24 * H - 2 * H); assert.equal(await faltar(), 168, "as de 29 dias e pouco ainda somam");
  await Missao.update({ inicioEm: new Date(agora() - 30 * 24 * H) }, { where: {} }); assert.equal(await faltar(), 24, "30 dias completos: zerou");
});
test("falta: as reservas caem, reabrem e avisam; a que começou e a de quem teve a falta desfeita ficam", async () => {
  const c = await cena(); const b = await novoAutonomo(), espera = await novoAutonomo();
  const m = await em(c, 0, { emHoras: -1, pessoas: [[c.a.conta, "confirmada"], [b.conta, "confirmada"]] }), dentro = await em(c, 0, { emHoras: -0.5, pessoas: [[c.a.conta, "confirmada"]] });
  const cheia = await em(c, 1, { vagas: 2, pagaAntes: true, pessoas: [[c.a.conta, "reservada"], [b.conta, "reservada"]] }), longe = await em(c, 5, { pessoas: [[c.a.conta, "reservada"]] });
  await ListaPessoa.create({ contaId: espera.conta.id, missaoId: cheia.id, tipo: "avise" }); const saldo = await saldoDe(c.unidade.id);
  for (const x of [c.a, b]) assert.equal((await c.dono.post(`${E}/${m.id}/pessoas/${x.conta.id}/falta`)).status, 200);
  assert.equal((await c.dono.delete(`${E}/${m.id}/pessoas/${b.conta.id}/falta`)).status, 200); await Promise.all([derrubarReservas(), derrubarReservas()]); await derrubarReservas();
  const s = async (x, a) => (await parte(x, a)).situacao; assert.deepEqual([await s(cheia, c.a), await s(longe, c.a), await s(dentro, c.a), await s(cheia, b)], ["perdeu", "perdeu", "confirmada", "reservada"]);
  const meus = (await Evento.findAll({ where: { contaId: c.a.conta.id } })).map((e) => e.titulo).sort(); assert.deepEqual(meus, ["Sua reserva caiu", "Sua reserva caiu", "Suas reservas estão suspensas"]);
  assert.deepEqual((await Evento.findAll({ where: { contaId: espera.conta.id } })).map((e) => e.titulo), ["Abriu um lugar"]); assert.equal(await saldoDe(c.unidade.id), saldo, "o lugar continua pago e aberto");
  const base = (await c.a.n.get("/v1/autonomo/base")).corpo.missions.find((x) => x.id === cheia.id); assert.deepEqual([base.lost, base.people.some((p) => p.id === "voce")], [[], false], "não é presença esquecida");
  assert.equal((await c.a.n.post(`${M}/${cheia.id}/presenca`)).corpo.error, "reserva-caiu"); assert.equal((await c.a.n.get("/v1/autonomo/reputacao")).corpo.presenca.faltas, 1);
  assert.equal((await c.dono.get(E)).corpo.itens.find((x) => x.id === cheia.id).lost.length, 0);
});
test("o autônomo nunca recebe a taxa: lista, detalhe, base, listas, avisos, ganhos e cópia dos dados", async () => {
  const c = await cena(); const extra = { taxaPct: 10, pagaAntes: true, centavos: 2000 }; const eq = await novaEquipe(); assert(eq);
  const feita = await em(c, -1, { ...extra, pessoas: [[c.a.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 8000 }]] }), aberta = await em(c, 1, extra), dela = await em(c, 2, { ...extra, pessoas: [[c.a.conta, "reservada"]] }), falta = await em(c, 0, { ...extra, emHoras: -1, pessoas: [[c.a.conta, "confirmada"]] });
  await ListaPessoa.create({ contaId: c.a.conta.id, missaoId: aberta.id, tipo: "salva" }); const n = c.a.n, respostas = [await reservar(c, aberta)];
  respostas.push(await n.delete(`${M}/${aberta.id}/reserva`)); await c.dono.post(`${E}/${falta.id}/pessoas/${c.a.conta.id}/falta`);
  for (const url of [L, `${L}/historico`, `${L}/${aberta.id}`, `${L}/${dela.id}`, `${L}/${feita.id}`, "/v1/autonomo/base", "/v1/autonomo/salvas", "/v1/autonomo/suspensao", "/v1/autonomo/reputacao", "/v1/avisos", "/v1/lgpd/copia", "/v1/autonomo/ganhos"]) { const r = await n.get(url); if (r.status === 404) continue; assert.equal(r.status, 200, `${url}: ${JSON.stringify(r.corpo)}`); respostas.push(r); }
  assert(respostas.length > 10, `${respostas.length}`);
  const chaves = (o, p = "") => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => [p + k, ...chaves(v, `${p}${k}.`)]) : []);
  for (const { corpo } of respostas) {
    assert.deepEqual(chaves(corpo).filter((k) => /taxa|feeRate|\bfee\b|settled|prepaid|comTaxa|custo/i.test(k.split(".").at(-1))), []);
    // R$ 80 da pessoa, R$ 88 da empresa: nem como número, nem escrito. Marca de versão, como "c7a22", não conta.
    assert.doesNotMatch(JSON.stringify(corpo), /(?<![\da-f-])(88|8800|22|2200)(?![\d-])(?!h)(?=[,}\]"])|88,00|22,00/);
  }
  assert.equal((await c.dono.get(`${E}/${aberta.id}`)).corpo.taxa, 10, "a empresa vê");
});
test("regra trocada: a reserva feita segue a dela; a nova, da mesma pessoa, segue a nova", async () => {
  const c = await cena({ unidades: ["Centro", "Sul"] }); const a = await em(c, 1), b = await em({ ...c, unidade: c.unidades[1] }, 1, { emHoras: 32 }), n = c.a.n;
  const r = await reservar(c, a); assert.equal(eu(r).ruleVersion, 1); assert.deepEqual([eu(r).rules.CONFIRM_UNTIL, eu(r).rules.CANCEL_UNTIL], [2, 2]);
  const vista = (await n.get(`${L}/${b.id}`)).corpo.bookRules; assert.equal(vista.ruleVersion, 1);
  const v2 = await trocarRegras({ CONFIRMA_DE_H: 20, CONFIRMA_ATE_H: 6, CANCELA_ATE_H: 10, SUSPENSAO_SEM_CONFIRMAR_H: 48, SUSPENSAO_DIAS: [2, 4], FALTAS_JANELA_DIAS: 10 });
  const mudou = await n.post(`${M}/${b.id}/reserva`, { ruleVersion: vista.ruleVersion }); assert.equal(mudou.status, 409); assert.equal(mudou.corpo.error, "regra-mudou"); assert.deepEqual([mudou.corpo.bookRules.ruleVersion, mudou.corpo.bookRules.CONFIRM_UNTIL], [v2, 6]);
  const nova = await n.post(`${M}/${b.id}/reserva`, { ruleVersion: v2 }); assert.equal(nova.status, 201, JSON.stringify(nova.corpo)); assert.deepEqual([eu(nova).ruleVersion, eu(nova).rules.PAUSE_UNCONFIRMED], [v2, 48]);
  const hora = async (m) => (m.inicioEm - agora()) / H;
  adiantar((await hora(b) - 19) * H); // a 11 h da antiga e a 19 h... da nova
  assert.equal((await n.post(`${M}/${b.id}/presenca`)).status, 200, "a nova confirma desde 20 h antes"); assert.equal(await hora(a) > 12, true); assert.equal((await n.post(`${M}/${a.id}/presenca`)).corpo.error, "cedo", "a antiga, só 12 h antes");
  adiantar((await hora(b) - 9.5) * H); const naoDa = await n.delete(`${M}/${b.id}/reserva`); assert.equal(naoDa.corpo.error, "prazo"); assert.match(naoDa.corpo.message, /menos de 10 horas/);
  assert.equal((await n.delete(`${M}/${a.id}/reserva`)).status, 200, "a antiga cancela até 2 h antes");
});
test("regra trocada: não confirmar e falta punem pela regra da reserva", async () => {
  const c = await cena(); const b = await novoAutonomo(); const m = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: 5, pessoas: [[c.a.conta, "reservada"]] });
  await trocarRegras({ CONFIRMA_ATE_H: 6, SUSPENSAO_SEM_CONFIRMAR_H: 48, SUSPENSAO_DIAS: [2, 4] }); const m2 = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: 5, pessoas: [[b.conta, "reservada"]] });
  await tirarSemConfirmacao(); assert.deepEqual([(await parte(m, c.a)).situacao, (await parte(m2, b)).situacao], ["reservada", "perdeu"], "o prazo da antiga ainda não fechou");
  adiantar(3.1 * H); await tirarSemConfirmacao(); const horas = async (x) => { const s = await Suspensao.findOne({ where: { contaId: x.conta.id }, order: [["criadoEm", "DESC"]] }); return (s.fimEm - s.inicioEm) / H; };
  assert.deepEqual([await horas(c.a), await horas(b)], [24, 48]);
  const f1 = await Participacao.create({ missaoId: (await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -1 })).id, contaId: b.conta.id, situacao: "confirmada", regraVersao: 1 }), f2 = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -1, pessoas: [[(await novoAutonomo()).conta, "confirmada"]] });
  await c.dono.post(`${E}/${f1.missaoId}/pessoas/${b.conta.id}/falta`); assert.equal(await horas(b), 24); const p2 = await Participacao.findOne({ where: { missaoId: f2.id } }); await c.dono.post(`${E}/${f2.id}/pessoas/${p2.contaId}/falta`); assert.equal(await horas({ conta: { id: p2.contaId } }), 48);
  const antes = await Suspensao.findAll({ order: ["id"], raw: true }); await trocarRegras({ SUSPENSAO_DIAS: [9] }); assert.deepEqual(await Suspensao.findAll({ order: ["id"], raw: true }), antes, "a suspensão em andamento não muda");
});
test("regra trocada: abertura e entrada são da missão; o limite de seguidas é o de agora e não derruba ninguém", async () => {
  const c = await cena({ unidades: ["Centro", "Sul"] }); const velha = await em(c, 7); assert.equal((await reservar(c, velha)).corpo.error, "fora-da-janela");
  await trocarRegras({ RESERVA_DIAS: 9, ENTRADA_ANTES_MIN: 120 }); const nova = await em(c, 7);
  assert.deepEqual((await c.a.n.get(L)).corpo.itens.map((x) => x.id), [nova.id]); assert.equal((await reservar(c, velha)).corpo.error, "fora-da-janela", "publicada na regra de 5 dias"); assert.equal((await reservar(c, nova)).status, 201);
  assert.equal((await c.a.n.get(`${L}/${nova.id}`)).corpo.rules.CHECKIN_FROM, 2);
  const d = await cena({ unidades: ["Centro", "Sul"] }); const sul = { ...d, unidade: d.unidades[1] }; for (const n of [1, 2, 3]) assert.equal((await reservar(d, await em(d, n))).status, 201);
  await trocarRegras({ SEGUIDAS_ESCOPO: "empresa" }); const r = await reservar(d, await em(sul, 4)); assert.equal(r.corpo.error, "seguidas"); assert.match(r.corpo.message, /na mesma empresa/);
  await trocarRegras({ SEGUIDAS_ESCOPO: "unidade", SEGUIDAS_MAX: 1 }); await derrubarReservas(); assert.equal(await Participacao.count({ where: { contaId: d.a.conta.id, situacao: "reservada" } }), 3, "reserva feita não cai"); assert.equal((await reservar(d, await em(d, 4))).corpo.max, 1);
  await trocarRegras({ SEGUIDAS_MAX: 3, SEGUIDAS_PAUSA_DIAS: 2 }); assert.equal((await reservar(d, await em(d, 5))).corpo.error, "seguidas", "agora pede dois dias livres");
  await trocarRegras({ SEGUIDAS_MAX: 0 }); assert.equal((await reservar(d, await em(d, 4))).status, 201, "0 desliga");
});
