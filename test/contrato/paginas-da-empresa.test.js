/**
 * As páginas da empresa com a resposta da API de verdade: as contas do próprio site leem /empresa/base e as listas,
 * para cada papel e para cada situação da empresa, e o resultado precisa ser o mesmo que a API já calculou.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { lancar } from "../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { doFront } from "../apoio/front.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir } from "../apoio/index.js";

const { companyStore } = await doFront("services/settings.js");
const loja = await doFront("lib/company.js"), custos = await doFront("lib/costs.js"), contas = await doFront("lib/bills.js"), parada = await doFront("lib/blocked.js");
before(subir); after(descer); beforeEach(limpar);

const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
/** O que a pessoa nunca pode ler: conta quebrada, campo que não veio e o número interno de uma unidade ou pessoa. */
const QUEBRADO = /undefined|NaN|null|\[object|Invalid Date|Infinity|[0-9a-f]{8}-[0-9a-f]{4}-/;
/** O mesmo que a tela tem na mão: os padrões do site com o que a base mandou por cima. */
const abrir = async (n) => { const base = ok(await n.get("/v1/empresa/base")); return { ...base, settings: { ...companyStore.defaults, ...base.settings } }; };
const feita = (centavos, mais = {}) => ({ entradaEm: agora(), saidaEm: agora(), horasOkEm: agora(), valorCentavos: centavos, ...mais });
const DIA = 24;

async function cheia() {
  const e = await novaEmpresa({ unidades: ["Centro", "Vila"] }), [a, b] = e.unidades, [p, q, r] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()];
  for (const u of e.unidades) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e6, texto: "Pix", chave: randomUUID() }, t));
  const m = (unidade, emHoras, pessoas = [], mais = {}) => novaMissao({ empresa: e.empresa, unidade, emHoras, pessoas, pagaAntes: true, taxaPct: 10, ...mais });
  await m(a, -30, [[p.conta, "finalizada", feita(8000, { notaPessoa: 5 })], [q.conta, "finalizada", { entradaEm: agora(), saidaEm: agora(), valorCentavos: 6000 }]]);
  await m(b, -40, [[p.conta, "finalizada", feita(7333)], [r.conta, "falta", { faltaEm: agora() }]], { funcao: "limpeza", vagas: 3 });
  await m(b, -50, [[q.conta, "analise", { acerto: { stage: "loja", hours: 3, from: 8, to: 11 } }]]);
  await m(a, -1, [[p.conta, "presente", { entradaEm: agora() }], [r.conta, "confirmada"]]);
  await m(a, 6, [[q.conta, "reservada"]], { vagas: 4 });
  await m(b, 30 * DIA, [], { vagas: 2 });
  await m(a, 48, [], { canceladaEm: agora() });
  await m(a, -100 * DIA, [[p.conta, "finalizada", feita(8000, { notaPessoa: 4 })]]);
  return { e, a, b, p, q, r };
}

test("cada papel abre as telas com a resposta de verdade, sem texto quebrado nem número interno à vista", async () => {
  const { e, b } = await cheia();
  for (const [papel, unidade] of [["dono"], ["gerente"], ["gerente", b.id], ["financeiro"], ["financeiro", b.id]]) {
    const { missions, settings, day, company } = await abrir((await novoGestor(e.empresa, papel, unidade)).n), nome = `${papel} ${unidade ? "de uma unidade" : "de todas"}`;
    assert.equal(loja.actor(settings).papel, papel, nome);
    const units = loja.unitsOf(settings), list = loja.ownMissions(missions, settings.unidades);
    assert.equal(units.length, unidade ? 1 : 2, nome); assert.ok(list.length, nome);
    const lido = JSON.stringify([loja.pending(list).map((x) => [x.title, x.text]), loja.companyNotices(list, settings, null, day).map((x) => [x.title, x.text]), list.map((m) => [m.unit, loja.situation(m), loja.missionCost(m)]),
      loja.numbers(list), loja.monthCost(list, day), loja.byUnit(list, units, day).map((u) => [u.nome, u.seats, u.taken]), contas.balances(company, units).map((u) => [u.name, u.value]), loja.costMonths(company.invoices, day, 0)]);
    assert.doesNotMatch(lido, QUEBRADO, nome);
    assert.equal(loja.limitOf(settings), 0, nome);
    assert.equal(parada.publishStop(settings), null, nome);
  }
});

test("os números da empresa valem para tudo, também para o que a base não traz", async () => {
  const { e, a, b } = await cheia(), { numeros, missions } = await abrir(e.n);
  assert.equal(missions.length, 6); // ficam de fora a de 100 dias atrás e a de daqui a 30
  assert.deepEqual([numeros.missoes, numeros.abertas, numeros.registros], [7, 3, { horarios: 5, avaliacoes: 2, publicadas: 8 }]);
  assert.deepEqual([[a, 4, 2], [b, 3, 1]].map(([u]) => [numeros.porUnidade[u.id].missoes, numeros.porUnidade[u.id].abertas]), [[4, 2], [3, 1]]);
});

test("Gastos: o mês, os meses, por unidade, por função e cada missão batem com a conta da tela", async () => {
  const { e, b } = await cheia(), dia = diaEm(agora()), nomes = contas.unitName;
  const { missions, settings } = await abrir(e.n), hoje = loja.ownMissions(missions, settings.unidades);
  // A de 100 dias atrás só existe na lista completa: é ela que a base não leva para a tela.
  const antiga = ok(await e.n.get("/v1/empresa/missoes?aba=encerradas&limite=50")).itens, todas = loja.ownMissions(antiga, settings.unidades).concat(hoje.filter((m) => !antiga.some((x) => x.id === m.id)));
  const linhas = custos.costRows(todas);
  for (const [mes, unidade] of [[], [dia.slice(0, 7)], [somarDias(dia, -100).slice(0, 7)], [undefined, b.id]]) {
    const r = ok(await e.n.get(`/v1/empresa/gastos?limite=50${mes ? `&mes=${mes}` : ""}${unidade ? `&unidade=${unidade}` : ""}`)), qual = mes ?? dia.slice(0, 7);
    const dela = linhas.filter((l) => l.date.startsWith(qual) && (!unidade || l.unit === unidade)), casas = (l) => ({ ...l, hours: Math.round(l.hours * 1e4) / 1e4 });
    assert.deepEqual(r.itens.map(casas).sort((x, y) => x.id.localeCompare(y.id)), dela.map(casas).sort((x, y) => x.id.localeCompare(y.id)), qual);
    assert.deepEqual(casas(r.soma), casas(custos.costSum(dela)), qual);
    assert.deepEqual(r.porUnidade.map(casas), custos.costBy(dela, "unit", nomes(settings.unidades)).map(casas)); assert.deepEqual(r.porFuncao.map(casas), custos.costBy(dela, "role").map(casas));
    assert.deepEqual(r.meses.map((m) => [m.key, m.name]), custos.costMonthsOf(linhas, dia)); assert.equal(r.total, dela.length);
    if (qual === dia.slice(0, 7)) assert.equal(r.booked, Math.round(loja.monthCost(todas.filter((m) => !unidade || m.unitId === unidade), dia).booked * 100) / 100);
    else assert.equal(r.booked, 0);
  }
});

test("Gastos: quem cuida de uma unidade só alcança a dela, o gerente não entra, e vem em partes", async () => {
  const { e, a, b } = await cheia(), mes = diaEm(agora()).slice(0, 7), uma = (await novoGestor(e.empresa, "financeiro", b.id)).n;
  const r = ok(await uma.get("/v1/empresa/gastos")); assert.ok(r.porUnidade.every((u) => u.id === b.id));
  assert.equal((await uma.get(`/v1/empresa/gastos?unidade=${a.id}`)).status, 404);
  assert.equal((await (await novoGestor(e.empresa, "gerente")).n.get("/v1/empresa/gastos")).status, 403);
  assert.equal((await e.n.get("/v1/empresa/gastos?mes=2026-13")).status, 400);
  const todas = ok(await e.n.get(`/v1/empresa/gastos?mes=${mes}&limite=50`)), um = ok(await e.n.get(`/v1/empresa/gastos?mes=${mes}&limite=1`));
  assert.deepEqual([um.itens.length, um.total, um.proximo, um.soma], [Math.min(1, todas.total), todas.total, todas.total > 1 ? "1" : null, todas.soma]);
  const vazia = ok(await (await novaEmpresa()).n.get("/v1/empresa/gastos"));
  assert.deepEqual([vazia.soma, vazia.itens, vazia.porUnidade, vazia.porFuncao, vazia.booked, vazia.meses.length], [{ pay: 0, fee: 0, total: 0, hours: 0, open: 0 }, [], [], [], 0, 1]);
  await e.empresa.update({ situacao: "desativada", motivo: "Pedido da empresa" });
  assert.equal((await e.n.get("/v1/empresa/gastos")).status, 200, "a empresa desativada ainda lê o que gastou");
});

test("unidade removida continua com o nome nas missões, no extrato e nas faturas antigas", async () => {
  const { e, a, b } = await cheia();
  await b.update({ removidaEm: agora() });
  const { settings, missions, company } = await abrir(e.n);
  assert.deepEqual([settings.unidades.map((u) => u.id), settings.unidadesAntigas], [[a.id], [{ id: b.id, nome: "Vila" }]]);
  const nome = contas.unitName([...settings.unidades, ...settings.unidadesAntigas]);
  for (const id of [...missions.map((m) => m.unit), ...company.moves.map((v) => v.unit), ...Object.keys(company.wallet)]) assert.doesNotMatch(nome(id), QUEBRADO);
  assert.deepEqual((await abrir((await novoGestor(e.empresa, "financeiro", a.id)).n)).settings.unidadesAntigas, [], "quem cuida de uma unidade não fica sabendo das outras");
});

test("Repetir a última: a base já diz qual foi, mesmo fora dos dias que ela traz", async () => {
  const { e, a } = await cheia();
  const { ids } = ok(await e.n.post("/v1/empresa/missoes", { roleId: "limpeza", unit: a.id, days: [somarDias(diaEm(agora()), 25)], start: 8, hours: 4, seats: 2 }), 201);
  const { settings, missions } = await abrir(e.n);
  assert.deepEqual([settings.ultima.id, settings.ultima.roleId, missions.some((m) => m.id === ids[0])], [ids[0], "limpeza", false]);
  assert.equal((await abrir((await novaEmpresa()).n)).settings.ultima, null);
});

/** O que a tela diz e o que a API responde precisam ser a mesma coisa, para cada papel que publica. */
const PARADAS = {
  desativada: [{ situacao: "desativada", motivo: "Pedido da empresa" }, 403, "conta-desativada"],
  encerrando: [{ encerramentoPedidoEm: new Date() }, 403, "empresa-encerrando"],
  bloqueada: [{ situacao: "bloqueada", bloqueioOrigem: "equipe", motivo: "Cadastro em conferência" }, 403, "empresa-bloqueada"],
};
const pedido = (u) => ({ roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start: 8, hours: 4, seats: 1 });
test("empresa que não pode publicar: a tela para pelo mesmo motivo que a API recusa", async () => {
  for (const [id, [campos, status, code]] of Object.entries(PARADAS)) {
    const e = await novaEmpresa(), g = await novoGestor(e.empresa, "gerente");
    await e.empresa.update(campos);
    for (const n of [e.n, g.n]) {
      const { settings } = await abrir(n), stop = parada.publishStop(settings), r = await n.post("/v1/empresa/missoes", pedido(e.unidades[0]));
      assert.equal(stop?.id, id); assert.doesNotMatch(`${stop.title} ${stop.text}`, QUEBRADO); assert.deepEqual([r.status, r.corpo.error], [status, code]);
    }
    if (id === "bloqueada") { const { settings, company, day } = await abrir(e.n), why = parada.blockedWhy(company.invoices, settings, day); assert.match(why.text, /Cadastro em conferência/); assert.equal(why.debt, false); }
  }
});
test("em verificação: a tela para com o mesmo recado para todos os papéis, sem dizer o motivo", async () => {
  const e = await novaEmpresa(), eq = await novaEquipe(), nota = "A assinatura não confere.";
  await M.Alerta.create({ contaId: e.conta.id, empresaId: e.empresa.id, origem: "documento", alvo: e.conta.id, doc: "contrato-social", recusa: "adulterado", nota, trava: true, regraVersao: 1, abertoPor: eq.conta.id, abertoEm: agora() });
  for (const n of [e.n, (await novoGestor(e.empresa, "gerente")).n, (await novoGestor(e.empresa, "financeiro")).n]) {
    const base = await abrir(n), stop = parada.publishStop(base.settings);
    assert.equal(stop?.id, "verificacao"); assert.doesNotMatch(JSON.stringify(base), /assinatura não confere|adulterado|fraude|suspeita/i);
  }
  const r = await e.n.post("/v1/empresa/missoes", pedido(e.unidades[0])); assert.deepEqual([r.status, r.corpo.error, r.corpo.message], [422, "conta-em-verificacao", parada.CHECKING_SAYS]);
});
test("sem procuração: o Responsável, o gerente e o convidado leem na tela o texto da API", async () => {
  const e = await novaEmpresa(), g = await novoGestor(e.empresa, "gerente");
  await e.gestor.update({ vinculo: "procurador" }); await g.gestor.update({ vinculo: "convidado" });
  for (const n of [e.n, g.n]) {
    const { settings } = await abrir(n), stop = parada.publishStop(settings), r = await n.post("/v1/empresa/missoes", pedido(e.unidades[0]));
    assert.deepEqual([r.status, r.corpo.error], [422, "sem-procuracao"]);
    assert.deepEqual([stop?.id, stop?.text], ["procuracao", r.corpo.message]);
  }
});
test("quem já veio traz, numa consulta só, os mesmos números do perfil que a tela de publicar usa para contar quem atende", async () => {
  const e = await novaEmpresa(), outra = await novaEmpresa(), [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], [u] = e.unidades;
  for (const [n, nota] of [[2, 5], [3, 4]]) await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -n * DIA, pessoas: [[a.conta, "finalizada", feita(8000, { notaPessoa: nota })]] });
  await novaMissao({ empresa: outra.empresa, unidade: outra.unidades[0], emHoras: -9 * DIA, pessoas: [[a.conta, "falta"]] });
  await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -5 * DIA, pessoas: [[b.conta, "finalizada", feita(8000)]] });
  await M.CursoFeito.create({ contaId: a.conta.id, curso: "caixa", em: agora() }); await M.Relacao.create({ empresaId: e.empresa.id, contaId: c.conta.id, tipo: "favorito" });
  const { itens } = ok(await e.n.get("/v1/empresa/pessoas?tipo=vieram")); assert.equal(itens.length, 2);
  for (const p of itens) { const perfil = ok(await e.n.get(`/v1/empresa/pessoas/${p.id}`)); for (const k of ["rating", "done", "presence", "trainings"]) assert.deepEqual(p[k], perfil[k], k); }
  const ana = itens.find((p) => p.id === a.conta.id); assert.deepEqual([ana.rating, ana.done, ana.presence, ana.trainings], [4.5, 2, 67, ["caixa"]]);
  const [nova] = ok(await e.n.get("/v1/empresa/pessoas?tipo=favoritos")).itens; assert.deepEqual([nova.rating, nova.done, nova.presence, nova.trainings], [0, 0, null, []], "favorito que ainda não trabalhou em lugar nenhum");
});
test("missão fora da janela da base: a lista inteira traz o mesmo que a base traria, e sem pedir continua resumida", async () => {
  const e = await novaEmpresa(), [u] = e.unidades; await novaMissao({ empresa: e.empresa, unidade: u, emHoras: 30 * DIA, recado: "Entre pela lateral." });
  await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -90 * DIA, recado: "Entre pela lateral." }); assert.equal((await abrir(e.n)).missions.length, 0);
  for (const aba of ["proximas", "encerradas"]) {
    const url = `/v1/empresa/missoes?aba=${aba}`, [inteira] = ok(await e.n.get(`${url}&inteiras=sim`)).itens, [curta] = ok(await e.n.get(url)).itens, detalhe = ok(await e.n.get(`/v1/empresa/missoes/${inteira.id}`));
    assert.deepEqual([inteira.notes, inteira.address], [detalhe.notes, detalhe.address]); assert.deepEqual(Object.keys(inteira).sort(), Object.keys(detalhe).sort()); assert.equal("address" in curta, false);
  }
  assert.equal((await e.n.get("/v1/empresa/missoes?inteiras=talvez")).status, 400);
});
