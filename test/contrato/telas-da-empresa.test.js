/** O que as telas Início, Missões e Publicar da empresa leem e enviam. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { numerosDaEmpresa } from "../../src/features/empresa-missoes/numeros-empresa.service.js";
import { regrasAgora } from "../../src/features/regras/regras.service.js";
import { lancar, saldoDe } from "../../src/features/saldo/saldo-lancar.service.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm, relogioDe, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa as criarEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir, trocarRegras, trocarConteudo } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", HORA = 36e5;
const daqui = (n) => somarDias(diaEm(agora()), n);
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [daqui(3)], start: 8, hours: 4, seats: 2, ...extra });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo));
const recarregar = (u, centavos) => M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos, texto: "Pix", chave: randomUUID() }, t));
/** Toda empresa paga antes: sem dizer o modo, ela já vem com saldo de sobra. */
const novaEmpresa = async (campos = {}) => { const e = await criarEmpresa(campos); if (campos.modo !== "saldo") for (const u of e.unidades) await recarregar(u, 1e8); return e; };
const trocar = async (chave, mudar) => {
  const { n } = await novaEquipe();
  return trocarConteudo(n, chave, mudar);
};

/** Publica outra versão das regras, como o painel faria. */
const novaRegra = async (mudar) => trocarRegras(mudar((await regrasAgora()).valores));
const precoDoCaixa = (centavos) => novaRegra((v) => ({ FUNCOES: v.FUNCOES.map((f) => (f.id === "caixa" ? { ...f, centavos } : f)) }));

test("publicar: preço que mudou depois que a tela abriu não passa em silêncio", async () => {
  const e = await novaEmpresa(), [u] = e.unidades;
  ok(await e.n.post(BASE, pedido(u, { total: 176 })), 201);
  await precoDoCaixa(2500);
  const r = await e.n.post(BASE, pedido(u, { total: 176 }));
  nega(r, 409, "valor-diferente");
  assert.deepEqual([r.corpo.people, r.corpo.fee, r.corpo.total, r.corpo.rate], [200, 20, 220, 25]);
  assert.equal(await M.Missao.count(), 1);
  ok(await e.n.post(BASE, pedido(u, { total: 220 })), 201);
  ok(await e.n.post(BASE, pedido(u, { bonus: 10, hours: 1.5, seats: 1, total: 45.38 })), 201);
  await precoDoCaixa(2055);
  ok(await e.n.post(BASE, pedido(u, { hours: 1.5, seats: 2, total: 67.82 })), 201);
});

test("publicar: curso criado pela equipe vale como requisito; curso que não existe, não", async () => {
  const e = await novaEmpresa(), [u] = e.unidades;
  const com = (id) => pedido(u, { needs: { trainings: [id] } });
  ok(await e.n.post(BASE, com("higiene")), 201);
  nega(await e.n.post(BASE, com("vendas")), 400, "dado-invalido");
  ok(await trocar("cursos", (l) => [...l, { ...l[0], id: "vendas", name: "Vendas" }]));
  ok(await e.n.post(`${BASE}/previa`, com("vendas")));
  ok(await e.n.post(BASE, com("vendas")), 201);
  const { roleId, start, hours, seats } = pedido(u);
  ok(await e.n.post("/v1/empresa/modelos", { roleId, start, hours, seats, trainings: ["vendas"] }), 201);
  nega(await e.n.post("/v1/empresa/modelos", { roleId, start, hours, seats, trainings: ["inventado"] }), 400, "dado-invalido");
});

test("planilha: curso criado pela equipe sai com o nome", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo();
  ok(await trocar("cursos", (l) => [...l, { ...l[0], id: "vendas", name: "Vendas" }]));
  const m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -30, exige: { rating: 0, trainings: ["vendas"], seal: "" }, pessoas: [[a.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 8000 }]] });
  assert.ok(m.id);
  const r = await e.n.get("/v1/empresa/missoes.csv");
  assert.equal(r.status, 200); assert.match(String(r.corpo), /Curso de vendas/);
});

test("encerrando: a prévia avisa e a publicação nega", async () => {
  const e = await novaEmpresa(), [u] = e.unidades;
  await e.empresa.update({ encerramentoPedidoEm: agora() });
  assert.match(ok(await e.n.post(`${BASE}/previa`, pedido(u))).errors.conta, /sendo encerrada/);
  nega(await e.n.post(BASE, pedido(u)), 403, "empresa-encerrando");
});

test("lista por número de página: as mesmas missões, na mesma ordem do cursor", async () => {
  const e = await novaEmpresa(), [u] = e.unidades;
  for (let i = 1; i <= 7; i++) await novaMissao({ empresa: e.empresa, unidade: u, emHoras: 24 * i });
  const p = (n) => e.n.get(`${BASE}?limite=3&pagina=${n}`).then(ok);
  const [um, dois, tres, quatro] = [await p(1), await p(2), await p(3), await p(4)];
  assert.deepEqual([um, dois, tres, quatro].map((l) => l.itens.length), [3, 3, 1, 0]);
  assert.equal(new Set([um, dois, tres].flatMap((l) => l.itens.map((m) => m.id))).size, 7);
  assert.deepEqual([um.total, tres.proximo, quatro.total], [7, null, 7]);
  const cursor = ok(await e.n.get(`${BASE}?limite=3&cursor=${um.proximo}`));
  assert.deepEqual(cursor.itens.map((m) => m.id), dois.itens.map((m) => m.id));
  nega(await e.n.get(`${BASE}?pagina=0`), 400, "dado-invalido");
});

test("dias com missão: até o fim do prazo, sem cancelada nem passada, só da unidade", async () => {
  const e = await novaEmpresa({ unidades: ["Centro", "Vila"] }), [a, b] = e.unidades;
  for (const [unidade, emHoras, extra] of [[a, 24 * 40], [a, 24 * 40], [a, 48, { canceladaEm: agora() }], [a, -48], [b, 72]]) await novaMissao({ empresa: e.empresa, unidade, emHoras, ...extra });
  assert.equal(ok(await e.n.get(`${BASE}/dias`)).dias.length, 2);
  const g = await novoGestor(e.empresa, "gerente", b.id);
  assert.equal(ok(await g.n.get(`${BASE}/dias`)).dias.length, 1);
  assert.equal((await g.n.get(`${BASE}/dias?unidade=${a.id}`)).status, 404);
  assert.deepEqual(ok(await (await novaEmpresa()).n.get(`${BASE}/dias`)), { dias: [] });
});

test("modelos: a última publicada vem junto, só do alcance de quem usa", async () => {
  const e = await novaEmpresa({ unidades: ["Centro", "Vila"] }), [a, b] = e.unidades;
  assert.equal(ok(await e.n.get("/v1/empresa/modelos")).ultima, null);
  ok(await e.n.post(BASE, pedido(a, { roleId: "limpeza", days: [daqui(50)], perks: ["lanche"], needs: { rating: 4.5 } })), 201);
  const { id, pay, ...ultima } = ok(await e.n.get("/v1/empresa/modelos")).ultima;
  assert.ok(id); assert.deepEqual(pay, { rate: 17, kind: "fixo", table: 17, min: null, max: null, was: 17, changed: false, note: "" });
  assert.deepEqual(ultima, { roleId: "limpeza", unit: a.id, start: 8, hours: 4, seats: 2, perks: ["lanche"], bonus: 0, rating: 4.5, trainings: [], seal: "" });
  assert.equal(ok(await (await novoGestor(e.empresa, "gerente", b.id)).n.get("/v1/empresa/modelos")).ultima, null);
});

test("números por unidade somam o total da empresa, e o gasto é só de quem cuida do dinheiro", async () => {
  const e = await novaEmpresa({ unidades: ["Centro", "Vila", "Nova"] }), [a, b, c] = e.unidades;
  const [p1, p2] = [await novoAutonomo(), await novoAutonomo()];
  const feita = (nota) => ({ horasOkEm: agora(), valorCentavos: 8000, notaPessoa: nota });
  await novaMissao({ empresa: e.empresa, unidade: a, emHoras: -5, pessoas: [[p1.conta, "finalizada", feita(5)], [p2.conta, "falta"]] });
  await novaMissao({ empresa: e.empresa, unidade: b, emHoras: -5, pessoas: [[p1.conta, "finalizada", feita(4)]] });
  await novaMissao({ empresa: e.empresa, unidade: a, emHoras: 1, vagas: 3, pessoas: [[p2.conta, "confirmada"]] });
  const { porUnidade: por, ...numeros } = ok(await e.n.get("/v1/empresa/base")).numeros;
  assert.deepEqual([por[a.id].seats, por[a.id].taken, por[a.id].people, por[a.id].hours, por[a.id].rating], [3, 1, 2, 4, "5"]);
  assert.deepEqual([por[b.id].seats, por[b.id].people, por[b.id].rating], [0, 1, "4"]);
  assert.deepEqual({ ...por[c.id] }, { seats: 0, taken: 0, people: 0, hours: 0, rating: "–", missoes: 0, abertas: 0, gastoMes: { done: 0, booked: 0 } });
  const total = await numerosDaEmpresa({ empresaId: e.empresa.id });
  for (const k of ["seats", "taken", "hours", "missoes", "abertas"]) assert.equal(Object.values(por).reduce((t, n) => t + n[k], 0), total[k], k);
  for (const k of ["done", "booked"]) assert.equal(Object.values(por).reduce((t, n) => t + n.gastoMes[k], 0), numeros.gastoMes[k], k);
  const g = ok(await (await novoGestor(e.empresa, "gerente", b.id)).n.get("/v1/empresa/base")).numeros;
  assert.deepEqual([Object.keys(g.porUnidade), g.porUnidade[b.id].gastoMes], [[b.id], null]);
});

test("quem excluiu a conta: fica sem nome nem foto, não recebe nota, favorito nem bloqueio", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo(), b = await novoAutonomo();
  const m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -30, pessoas: [[a.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 8000 }], [b.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 8000 }]] });
  await a.autonomo.update({ nome: "Conta excluída" });
  await a.conta.update({ excluidaEm: agora() });
  const gente = ok(await e.n.get(`${BASE}/${m.id}`)).people;
  assert.deepEqual(gente.map((p) => p.gone), [true, undefined]);
  assert.equal(gente[0].foto, "");
  nega(await e.n.post(`${BASE}/${m.id}/pessoas/${a.conta.id}/avaliacao`, { stars: 5 }), 422, "conta-excluida");
  ok(await e.n.post(`${BASE}/${m.id}/pessoas/${b.conta.id}/avaliacao`, { stars: 5 }));
  assert.equal(ok(await e.n.get(`/v1/empresa/pessoas/${a.conta.id}`)).gone, true);
  nega(await e.n.put(`/v1/empresa/favoritos/${a.conta.id}`), 422, "conta-excluida");
  nega(await e.n.put(`/v1/empresa/bloqueados/${a.conta.id}`), 422, "conta-excluida");
  ok(await e.n.delete(`/v1/empresa/favoritos/${a.conta.id}`));
  assert.deepEqual(ok(await e.n.get("/v1/empresa/pessoas?tipo=vieram")).itens.map((p) => p.gone).sort(), [false, true]);
});

test("check-in que veio da fila: a loja só confere quando a pessoa já saiu", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo();
  const m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -1, vagas: 1 });
  const [from, to] = [m.inicioMin, m.inicioMin + 240].map(relogioDe);
  await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "analise", entradaEm: m.inicioEm, acerto: { kind: "entrada", from, to, hours: 4, reason: "celular", text: "Check-in feito sem internet.", on: m.dia, stage: "loja" } });
  const p = `${BASE}/${m.id}/pessoas/${a.conta.id}`;
  nega(await e.n.post(`${p}/horarios/aceitar`), 422, "nao-terminou");
  nega(await e.n.post(`${p}/horas/propor`, { to: relogioDe(m.inicioMin + 120) }), 422, "nao-terminou");
  adiantar(3 * HORA + 6e4);
  assert.equal(ok(await e.n.post(`${p}/horarios/aceitar`)).people[0].value, 80);
});

test("as telas acham na resposta todo campo que leem", async () => {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades, a = await novoAutonomo();
  await recarregar(u, 100000);
  ok(await e.n.post(BASE, pedido(u, { days: [daqui(1)], perks: ["lanche"], needs: { rating: 4 } })), 201);
  const m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -5, pessoas: [[a.conta, "finalizada", { entradaEm: new Date(agora() - 5 * HORA), saidaEm: new Date(agora() - HORA) }]] });
  const base = ok(await e.n.get("/v1/empresa/base"));
  const DA_MISSAO = ["id", "role", "company", "unit", "date", "start", "hours", "seats", "rate", "notes", "address", "needs", "perks", "bonus", "canceled", "code", "people", "by", "at", "batch", "prepaid", "settled"];
  for (const x of base.missions) for (const k of DA_MISSAO) assert.ok(k in x, k);
  const [p] = base.missions.find((x) => x.id === m.id).people;
  for (const k of ["id", "name", "status", "hoursOk", "rating", "in", "out", "foto"]) assert.ok(k in p, k);
  assert.equal(typeof p.in, "number");
  for (const k of ["quem", "nome", "foto", "sobre", "unidades", "gestores", "limite", "modo", "conta", "contaMotivo", "encerramentoPedidoEm", "autoHoras", "modelos", "lidos"]) assert.ok(k in base.settings, k);
  for (const k of ["name", "favorites", "blocked", "wallet", "invoices"]) assert.ok(k in base.company, k);
  const lista = ok(await e.n.get(`${BASE}?aba=conferir`));
  for (const k of ["itens", "proximo", "total", "numeros", "conferir", "meses"]) assert.ok(k in lista, k);
  const pessoa = ok(await e.n.get(`/v1/empresa/pessoas/${a.conta.id}`));
  for (const k of ["name", "foto", "gone", "done", "here", "rating", "presence", "trainings", "reviews", "reviewsTotal"]) assert.ok(k in pessoa, k);
});

/* Taxa do Ponto União: 10% por cima, só para a empresa ver. */
const movimentos = async (u) => (await M.Movimento.findAll({ where: { unidadeId: u.id }, order: [["em", "ASC"]] })).map((m) => [m.texto, m.centavos]);
test("taxa: publicar, mudar lugares, falta, hora extra, saída antes e cancelar acertam o saldo junto", async () => {
  { const [ano, mes] = diaEm(agora()).split("-").map(Number); adiantar(Date.UTC(ano, mes, 15, 15) - agora()); } // dia 15, ao meio-dia: a missão começa e termina no mesmo mês, e o Início soma o mês
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades; await recarregar(u, 100_000);
  await precoDoCaixa(2055);
  // 1,5 hora a 20,55 = 30,83 (30,825 arredondado); taxa 3,08; por pessoa, 33,91.
  const previa = ok(await e.n.post(`${BASE}/previa`, pedido(u, { hours: 1.5, seats: 3, days: [daqui(1), daqui(2)] })));
  assert.deepEqual([previa.people, previa.taxa, previa.fee, previa.total, previa.left], [184.98, 10, 18.48, 203.46, 796.54]);
  const { ids } = ok(await e.n.post(BASE, pedido(u, { hours: 1.5, seats: 3, days: [daqui(1), daqui(2)], total: 203.46 })), 201);
  assert.equal(await saldoDe(u.id), 100_000 - 6 * 3391);
  // A regra muda depois: o que já foi publicado continua com a taxa de antes.
  await novaRegra(() => ({ TAXA_MISSAO_PCT: 20 }));
  ok(await e.n.patch(`${BASE}/${ids[1]}`, { seats: 2 })); assert.equal(await saldoDe(u.id), 100_000 - 5 * 3391);
  ok(await e.n.delete(`${BASE}/${ids[1]}`)); assert.equal(await saldoDe(u.id), 100_000 - 3 * 3391);
  const [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()];
  const m = await M.Missao.findByPk(ids[0]);
  await m.update({ inicioEm: new Date(agora().getTime() - 60 * 6e4), fimEm: new Date(agora().getTime() + 30 * 6e4) });
  await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "confirmada" });
  await M.Participacao.create({ missaoId: m.id, contaId: b.conta.id, situacao: "presente", entradaEm: m.inicioEm });
  await M.Participacao.create({ missaoId: m.id, contaId: c.conta.id, situacao: "presente", entradaEm: m.inicioEm });
  const p = (x) => `${BASE}/${m.id}/pessoas/${x.conta.id}`;
  ok(await e.n.post(`${p(a)}/falta`)); assert.equal(await saldoDe(u.id), 100_000 - 2 * 3391);
  ok(await e.n.delete(`${p(a)}/falta`)); ok(await e.n.post(`${p(a)}/falta`)); assert.equal(await saldoDe(u.id), 100_000 - 2 * 3391, "desfazer e refazer não ganha nem perde");
  // b fica mais meia hora: 2 h = 41,10 + 4,11 = 45,21; sai a diferença para 33,91.
  ok(await e.n.post(`${p(b)}/extra`, { hours: 0.5 })); ok(await b.n.post(`/v1/missoes/${m.id}/extra/resposta`, { ok: true }));
  assert.equal(await saldoDe(u.id), 100_000 - 3391 - 4521);
  // c sai agora: 60 minutos = 20,55 + 2,06 = 22,61.
  ok(await e.n.post(`${p(c)}/saida`)); ok(await e.n.post(`${p(c)}/horas/confirmar`));
  assert.equal(await saldoDe(u.id), 100_000 - 4521 - 2261);
  assert.equal((await M.Participacao.findOne({ where: { missaoId: m.id, contaId: c.conta.id } })).valorCentavos, 2055, "a pessoa recebe sem desconto");
  assert.deepEqual((await movimentos(u)).slice(-2), [["Hora extra", -(4521 - 3391)], ["Horas não trabalhadas", 3391 - 2261]]);
  const base = ok(await e.n.get("/v1/empresa/base")).numeros.gastoMes;
  assert.equal(base.done + base.booked, 22.61 + 33.91, "o gasto do Início inclui a taxa");
  // Quem trabalha nunca vê: nem o campo, nem o valor.
  for (const rota of ["base", `missoes/${m.id}`, "ganhos", "ganhos/extrato"]) {
    const r = await c.n.get(`/v1/autonomo/${rota}`); assert.equal(r.status, 200, rota);
    assert.doesNotMatch(JSON.stringify(r.corpo), /taxa(Pct|_pct)?":10|22[.,]61|33[.,]91|Taxa do Ponto União|"prepaid"/, rota);
  }
});
test("taxa: a empresa que tinha fatura também paga antes, e a missão antiga sem taxa continua sem", async () => {
  const e = await criarEmpresa({ modo: "fatura" }), [u] = e.unidades;
  nega(await e.n.post(BASE, pedido(u)), 422, "saldo-insuficiente");
  await recarregar(u, 17_599); nega(await e.n.post(BASE, pedido(u)), 422, "saldo-insuficiente");
  await recarregar(u, 1); const { ids: [id] } = ok(await e.n.post(BASE, pedido(u)), 201); assert.equal(await saldoDe(u.id), 0);
  const m = ok(await e.n.get(`${BASE}/${id}`)); assert.deepEqual([m.prepaid, m.taxa, m.opensOn], [true, 10, daqui(-2)]);
  const velha = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: 30, vagas: 2, pagaAntes: true });
  ok(await e.n.delete(`${BASE}/${velha.id}`)); assert.equal(await saldoDe(u.id), 16_000);
});
test("prévia: quem está no limite de seguidas na unidade não conta entre os que podem reservar", async () => {
  const e = await novaEmpresa({ unidades: ["Centro", "Vila"] }), [u, vila] = e.unidades, [a, b] = [await novoAutonomo(), await novoAutonomo()];
  for (const n of [1, 2, 3]) await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -24 * n, pessoas: [[a.conta, "finalizada"], ...(n > 1 ? [[b.conta, "finalizada"]] : [])] });
  const ver = async (x, days) => { const r = ok(await e.n.post(`${BASE}/previa`, pedido(x, { days, start: 23.5, hours: 1 }))); return [r.known, r.fits, r.resting]; };
  assert.deepEqual(await ver(u, [daqui(0)]), [2, 1, 1]);
  assert.deepEqual(await ver(u, [daqui(0), daqui(4)]), [2, 2, 0], "em algum dos dias ela pode");
  assert.deepEqual(await ver(vila, [daqui(0)]), [2, 2, 0], "o limite é de cada unidade");
});
