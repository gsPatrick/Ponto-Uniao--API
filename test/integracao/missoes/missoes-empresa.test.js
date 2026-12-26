import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { gastoDoMes, numerosDaEmpresa } from "../../../src/features/empresa-missoes/numeros-empresa.service.js";
import { missoesDaBase } from "../../../src/features/empresa-missoes/lista-empresa.service.js";
import { suspensaoAtiva } from "../../../src/features/suspensao/suspensao.service.js";
import { lancar, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { contarConsultas, descer, limpar, modelos as M, novaEmpresa as criarEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", HORA = 36e5;
const hoje = () => diaEm(agora());
const daqui = (n) => somarDias(hoje(), n);
const pedido = (unidade, extra = {}) => ({ roleId: "caixa", unit: unidade.id, days: [daqui(3)], start: 8, hours: 4, seats: 2, ...extra });
const chave = (k = randomUUID()) => ({ "idempotency-key": k });
const recarregar = (u, centavos) => M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos, texto: "Pix", chave: randomUUID() }, t));
/** Toda empresa paga antes: sem dizer o modo, ela já vem com saldo de sobra. */
const novaEmpresa = async (campos = {}) => { const e = await criarEmpresa(campos); if (campos.modo !== "saldo") for (const u of e.unidades) await recarregar(u, 1e8); return e; };
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo));
const parte = (m, conta) => M.Participacao.findOne({ where: { missaoId: m.id, contaId: conta.id }, order: [["criadoEm", "DESC"]] });
const titulos = async (onde) => (await M.Evento.findAll({ where: onde, order: [["em", "ASC"]] })).map((e) => e.titulo);
/** Empresa com uma missão e uma pessoa nela. */
async function cena({ situacao = "confirmada", campos, modo = "fatura", saldo = 0, ...missao } = {}) {
  const e = await novaEmpresa({ modo }); const [u] = e.unidades; const a = await novoAutonomo();
  if (saldo) await recarregar(u, saldo);
  const m = await novaMissao({ empresa: e.empresa, unidade: u, vagas: 1, pagaAntes: modo === "saldo", ...missao });
  const c = typeof campos === "function" ? campos(m) : campos;
  await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao, ...c });
  return { ...e, u, a, m, p: `${BASE}/${m.id}/pessoas/${a.conta.id}` };
}
const depois = (m, h) => new Date(m.inicioEm.getTime() + h * HORA);
const relogio = (d) => d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/* Publicar */
test("publicar: o servidor decide valor, autor, endereço e código, e ignora o que a tela manda", async () => {
  const { n, empresa, unidades: [u], gestor } = await novaEmpresa();
  const c = ok(await n.post(BASE, pedido(u, { days: [daqui(5), daqui(3)], start: 22, hours: 6, bonus: 20, needs: { rating: 4.5, trainings: ["caixa", "seguranca"], seal: "pontual" }, perks: ["lanche", "lanche"], notes: " Oi ", rate: 999, by: "Outro", address: "Falso", code: "000000", prepaid: true })), 201);
  assert.equal(c.ids.length, 2);
  const [m1, m2] = await Promise.all(c.ids.map((id) => M.Missao.findByPk(id)));
  assert.equal(m1.dia, daqui(5)); assert.equal(m2.dia, daqui(3)); assert.equal(m1.lote, m2.lote);
  assert.equal(m1.valorHoraCentavos, 2400); assert.equal(m1.publicadaPorNome, gestor.nome); assert.equal(m1.endereco, u.endereco); assert.equal(m1.pagaAntes, true, "com a fatura desligada, toda empresa paga antes"); assert.deepEqual([m1.taxaPct, m1.regraVersao], [10, 1]);
  assert.equal(m1.fimEm - m1.inicioEm, 6 * HORA); assert.equal(m1.empresaId, empresa.id);
  const v = ok(await n.get(`${BASE}/${m1.id}`));
  assert.match(v.code, /^\d{6}$/); assert.notEqual(v.code, "000000"); assert(!m1.codigoCifrado.toString("utf8").includes(v.code));
  assert.deepEqual([v.start, v.hours, v.rate, v.bonus, v.notes, v.perks, v.needs, v.place], [22, 6, 24, 20, "Oi", ["lanche"], { rating: 4.5, trainings: ["caixa", "seguranca"], seal: "pontual" }, empresa.nome]);
  assert.equal(await M.Auditoria.count({ where: { acao: "missao.publicar" } }), 1);
});
test("publicar: o que a função já exige não se repete nos requisitos", async () => {
  const { n, unidades: [u] } = await novaEmpresa();
  const c = ok(await n.post(BASE, pedido(u, { roleId: "acougue", needs: { rating: 0, trainings: ["acougue"], seal: "" } })), 201);
  assert.equal((await M.Missao.findByPk(c.ids[0])).exige, null);
});
test("publicar: limites, dias e passado", async () => {
  const { n, unidades: [u] } = await novaEmpresa();
  for (const [extra, campo] of [[{ hours: 9 }, "hours"], [{ hours: 0.5 }, "hours"], [{ start: 8.25 }, "start"], [{ start: 24 }, "start"], [{ seats: 21 }, "seats"], [{ seats: 0 }, "seats"], [{ bonus: 15 }, "bonus"],
    [{ roleId: "piloto" }, "roleId"], [{ days: [] }, "days"], [{ days: ["2026-02-30"] }, "days"], [{ days: [daqui(3), daqui(3)] }, "days"], [{ perks: ["carro"] }, "perks"], [{ notes: "x".repeat(601) }, "notes"], [{ needs: { rating: 3 } }, "needs"]]) {
    const r = await n.post(BASE, pedido(u, extra)); nega(r, 400, "dado-invalido"); assert.equal(r.corpo.campo, campo, JSON.stringify(extra));
  }
  nega(await n.post(BASE, pedido(u, { days: [daqui(3), daqui(-1)] })), 422, "horario");
  nega(await n.post(BASE, pedido(u, { days: [daqui(120)] })), 422, "horario");
  const r = await n.post(BASE, pedido(u, { days: [hoje()], start: 0 })); nega(r, 422, "horario"); assert.match(r.corpo.message, /^Hoje às 0h já passou/);
  assert.equal(await M.Missao.count(), 0);
});
test("publicar: 60 dias de uma vez, com um só débito; sem saldo, nada entra", async () => {
  const { n, unidades: [u] } = await novaEmpresa({ modo: "saldo" });
  const fim = daqui(58); const days = Array.from({ length: 58 }, (_, i) => daqui(i + 1)); assert.equal(days.at(-1), fim);
  await recarregar(u, 58 * 17600 - 1);
  nega(await n.post(BASE, pedido(u, { days })), 422, "saldo-insuficiente");
  assert.deepEqual([await M.Missao.count(), await M.Auditoria.count(), await saldoDe(u.id)], [0, 0, 58 * 17600 - 1]);
  await recarregar(u, 1);
  const c = ok(await n.post(BASE, pedido(u, { days })), 201);
  assert.equal(c.ids.length, 58); assert.equal(await saldoDe(u.id), 0);
  const [mov] = await M.Movimento.findAll({ where: { tipo: "missao" } }); assert.deepEqual([mov.texto, mov.centavos], ["58 missões publicadas", -58 * 17600]);
});
test("publicar: duas ao mesmo tempo não gastam o mesmo saldo, e a mesma chave não publica de novo", async () => {
  const { n, unidades: [u] } = await novaEmpresa({ modo: "saldo" }); await recarregar(u, 17600);
  const rs = await Promise.all([n.post(BASE, pedido(u)), n.post(BASE, pedido(u))]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 422]); assert.equal(await M.Missao.count(), 1);
  await recarregar(u, 176000);
  const k = chave(); const a = ok(await n.post(BASE, pedido(u), k), 201), b = ok(await n.post(BASE, pedido(u), k), 201);
  assert.deepEqual(a, b); assert.equal(await M.Missao.count(), 2); assert.equal(await saldoDe(u.id), 158400);
  nega(await n.post(BASE, pedido(u, { seats: 3 }), k), 409, "chave-repetida");
});
test("publicar: bloqueada, desativada, papel, unidade e outro tipo de conta", async () => {
  const { n, empresa, unidades: [centro, vila] } = await novaEmpresa({ unidades: ["Centro", "Vila"] }); const outra = await novaEmpresa();
  nega(await n.post(BASE, pedido(outra.unidades[0])), 404, "nao-existe");
  const gerente = await novoGestor(empresa, "gerente", vila.id), financeiro = await novoGestor(empresa, "financeiro"), a = await novoAutonomo();
  ok(await gerente.n.post(BASE, pedido(vila)), 201); nega(await gerente.n.post(BASE, pedido(centro)), 404, "nao-existe");
  nega(await financeiro.n.post(BASE, pedido(centro)), 403, "sem-permissao"); nega(await a.n.post(BASE, pedido(centro)), 401, "sem-sessao");
  await vila.update({ removidaEm: agora() }); nega(await n.post(BASE, pedido(vila)), 404, "nao-existe");
  await empresa.update({ situacao: "bloqueada" }); nega(await n.post(BASE, pedido(centro)), 403, "empresa-bloqueada");
  ok(await n.get(BASE));
  await empresa.update({ situacao: "desativada" }); nega(await n.get(BASE), 403, "conta-desativada");
});
test("publicar no fuso da unidade", async () => {
  const { n, unidades: [u] } = await novaEmpresa(); await u.update({ fuso: "America/Manaus" });
  const c = ok(await n.post(BASE, pedido(u)), 201); const m = await M.Missao.findByPk(c.ids[0]);
  assert.equal(m.inicioEm.toISOString(), `${daqui(3)}T12:00:00.000Z`); assert.equal(m.fuso, "America/Manaus");
});
test("prévia: conta, choque, limite, saldo e quantas pessoas conhecidas atendem", async () => {
  const { n, empresa, unidades: [u] } = await novaEmpresa({ limiteCentavos: 10000 });
  const [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()];
  await novaMissao({ empresa, unidade: u, emHoras: -48, vagas: 3, pessoas: [[a.conta, "finalizada", { notaPessoa: 5 }], [b.conta, "finalizada", { notaPessoa: 3 }], [c.conta, "finalizada", { notaPessoa: 5 }]] });
  await M.Relacao.create({ empresaId: empresa.id, contaId: c.conta.id, tipo: "bloqueado" });
  const v = ok(await n.post(`${BASE}/previa`, pedido(u, { needs: { rating: 4 }, bonus: 10 })));
  assert.deepEqual([v.rate, v.value, v.total, v.known, v.fits, v.wallet, v.twin, v.errors], [22, 88, 193.6, 2, 1, 1000000, null, {}]);
  const { ids: [id] } = ok(await n.post(BASE, pedido(u, { start: 10 })), 201);
  assert.equal(ok(await n.post(`${BASE}/previa`, pedido(u))).twin.id, id);
  assert.equal(ok(await n.post(`${BASE}/previa`, pedido(u, { roleId: "estoque" }))).twin, null);
  assert.equal(ok(await n.post(`${BASE}/previa`, pedido(u, { start: 6 }))).twin, null, "encostar não é bater");
  const amanha = ok(await n.post(`${BASE}/previa`, pedido(u, { days: [daqui(1)] })));
  if (daqui(1).slice(0, 7) === hoje().slice(0, 7)) assert(amanha.over > 0);
  await M.sequelize.transaction(async (t) => lancar({ unidadeId: u.id, tipo: "missao", centavos: -(await saldoDe(u.id, t)), texto: "gasto", chave: "zera" }, t));
  const s = ok(await n.post(`${BASE}/previa`, pedido(u))); assert.deepEqual([s.wallet, s.left, s.errors.saldo], [0, -176, "O saldo desta unidade não cobre a missão."]);
  assert.equal(ok(await n.post(`${BASE}/previa`, pedido(u, { days: [] }))).total, 0);
});

/* Listas */
test("abas, filtros, busca sem acento e alcance da unidade", async () => {
  const { n, empresa, unidades: [centro, sao] } = await novaEmpresa({ unidades: ["Centro", "São João"] });
  const jo = await novoAutonomo({ nome: "José Araújo" }), li = await novoAutonomo({ nome: "Lia Souza" });
  const em = (x) => novaMissao({ empresa, unidade: centro, ...x });
  const futura = await em({ emHoras: 30, funcao: "acougue", pessoas: [[jo.conta, "reservada"]], vagas: 1 });
  const noite = await em({ emHoras: 80, unidade: sao });
  const conferir = await em({ emHoras: -30, pessoas: [[li.conta, "finalizada"]] });
  const semCheckin = await em({ emHoras: -31, pessoas: [[li.conta, "confirmada"]] });
  const negada = await em({ emHoras: -32, pessoas: [[li.conta, "barrada", { negada: { stage: "loja" } }]] });
  const informado = await em({ emHoras: -33, pessoas: [[li.conta, "analise", { acerto: { stage: "loja", hours: 4 } }]] });
  const semSaida = await em({ emHoras: -34, pessoas: [[li.conta, "presente"]] });
  const feita = await em({ emHoras: -60, pessoas: [[li.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 6000 }]] });
  const cancelada = await em({ emHoras: 40, canceladaEm: agora() });
  const revisao = await em({ emHoras: -61, pessoas: [[li.conta, "analise", { acerto: { stage: "revisao", hours: 3 } }]] });
  const viva = await em({ emHoras: -1, pessoas: [[jo.conta, "presente", { entradaEm: agora() }]], vagas: 1 });
  const ids = async (q, quem = n) => { const l = ok(await quem.get(`${BASE}?${q}`)); assert.equal(l.itens.length, l.total); return l.itens.map((m) => m.id); };
  assert.deepEqual(await ids("aba=proximas"), [viva, futura, noite].map((m) => m.id));
  assert.deepEqual(await ids("aba=conferir"), [semSaida, informado, negada, semCheckin, conferir].map((m) => m.id));
  assert.deepEqual(await ids("aba=encerradas"), [cancelada, feita, revisao].map((m) => m.id));
  assert.deepEqual(await ids("busca=acougue"), [futura.id]); assert.deepEqual(await ids(`busca=${encodeURIComponent("araujo AÇOU")}`), [futura.id]);
  assert.deepEqual(await ids("busca=sao%20joao"), [noite.id]); assert.deepEqual(await ids("busca=100%25"), []);
  assert.deepEqual(await ids("comVaga=true"), [noite.id]); assert.deepEqual(await ids(`unidade=${sao.id}`), [noite.id]); assert.deepEqual(await ids("funcao=acougue"), [futura.id]);
  assert.deepEqual(await ids(`dia=${noite.dia}`), [noite.id]);
  const e = ok(await n.get(`${BASE}?aba=encerradas`)); assert.deepEqual([e.numeros.value, e.conferir], [120, 5]); assert(e.meses.includes(feita.dia.slice(0, 7)));
  const p = ok(await n.get(BASE)); assert.deepEqual(p.numeros, { seats: 4, taken: 2, value: 80 + 80 + 160 });
  assert.equal(p.itens[0].notes, undefined);
  const gerente = await novoGestor(empresa, "gerente", sao.id);
  assert.deepEqual(await ids("aba=proximas", gerente.n), [noite.id]); nega(await gerente.n.get(`${BASE}?unidade=${centro.id}`), 404, "nao-existe");
  nega(await gerente.n.get(`${BASE}/${futura.id}`), 404, "nao-existe"); nega(await (await novaEmpresa()).n.get(`${BASE}/${futura.id}`), 404, "nao-existe");
  const base = await missoesDaBase((await M.Gestor.findOne({ where: { papel: "dono", empresaId: empresa.id } }))); assert.equal(base.length, 11);
});
test("missão da noite aparece no dia seguinte", async () => {
  const { n, unidades: [u] } = await novaEmpresa(); const { ids } = ok(await n.post(BASE, pedido(u, { start: 22, hours: 6 })), 201);
  assert.equal(ok(await n.get(`${BASE}?dia=${daqui(4)}`)).itens[0].id, ids[0]); assert.equal(ok(await n.get(`${BASE}?dia=${daqui(5)}`)).total, 0);
});
test("empresa vazia: listas, planilha e números", async () => {
  const { n, empresa } = await novaEmpresa();
  assert.deepEqual(ok(await n.get(BASE)), { itens: [], proximo: null, total: 0, numeros: { seats: 0, taken: 0, value: 0 }, conferir: 0, meses: [] });
  assert.equal(String(ok(await n.get("/v1/empresa/missoes.csv"))).split("\r\n").length, 1);
  assert.deepEqual(ok(await n.get("/v1/empresa/pessoas?tipo=vieram")), { itens: [], proximo: null, total: 0 });
  assert.deepEqual(await numerosDaEmpresa({ empresaId: empresa.id }), { seats: 0, taken: 0, people: 0, hours: 0, rating: "–", missoes: 0, abertas: 0, gastoMes: { done: 0, booked: 0 }, registros: { horarios: 0, avaliacoes: 0, publicadas: 0 } });
});
test("volume: 600 missões, páginas sem repetir e sem uma consulta por missão", async () => {
  const { n, empresa, unidades: [u] } = await novaEmpresa(); const gente = []; for (let i = 0; i < 5; i++) gente.push((await novoAutonomo()).conta);
  const molde = (await novaMissao({ empresa, unidade: u })).get({ plain: true });
  const linhas = Array.from({ length: 599 }, (_, i) => { const inicioEm = new Date(molde.inicioEm.getTime() + (i % 200) * HORA); return { ...molde, id: randomUUID(), inicioEm, fimEm: new Date(+inicioEm + 4 * HORA), dia: diaEm(inicioEm) }; });
  await M.Missao.bulkCreate(linhas); await M.Participacao.bulkCreate(linhas.flatMap((m) => gente.map((c) => ({ missaoId: m.id, contaId: c.id, situacao: "reservada" }))));
  const vistos = new Set(); let cursor = "", paginas = 0; const t = performance.now();
  do { const [r, consultas] = await contarConsultas(() => n.get(`${BASE}?limite=100${cursor && `&cursor=${cursor}`}`)), l = ok(r); assert(consultas < 15, `${consultas} consultas na página ${paginas + 1}`); assert.equal(l.total, 600); l.itens.forEach((m) => vistos.add(m.id)); cursor = l.proximo; paginas++; } while (cursor);
  assert.equal(vistos.size, 600); assert.equal(paginas, 6); assert((performance.now() - t) / paginas < 1500);
  nega(await n.get(`${BASE}?cursor=lixo`), 400, "dado-invalido");
});
test("planilha: 20 colunas, só quem trabalhou, sem fórmula", async () => {
  const { n, empresa, unidades: [u] } = await novaEmpresa(); const a = await novoAutonomo({ nome: "=SOMA(A1)" }), b = await novoAutonomo();
  const m = await novaMissao({ empresa, unidade: u, emHoras: -50, adicional: 10, oferece: ["lanche"], exige: { rating: 4.5, trainings: ["higiene"], seal: "pontual" }, pessoas: [[b.conta, "falta"]] });
  await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "finalizada", entradaEm: m.inicioEm, saidaEm: depois(m, 2), horasOkEm: agora(), valorCentavos: 4000, pelaLoja: true });
  const r = await n.get("/v1/empresa/missoes.csv"); const [cab, linha, fim] = String(ok(r)).split("\r\n");
  assert.equal(cab.split(";").length, 20); assert.equal(fim, undefined); assert.match(r.cabecalhos.get("content-disposition"), /ponto-uniao-missoes\.csv/);
  const v = linha.split(";").map((x) => x.slice(1, -1)); assert.equal(v.length, 20);
  assert.deepEqual([v[4], v[8], v[9], v[10], v[11], v[12], v[13], v[14], v[15]], ["'=SOMA(A1)", "2,00", "20,00", "10%", "40,00", "Sim", "Sim", "Nota 4,5 ou mais, Curso de higiene de alimentos, Conquista Pontual", "Lanche"]);
  assert.equal(String(ok(await n.get("/v1/empresa/missoes.csv?funcao=limpeza"))).split("\r\n").length, 1);
});
test("código: só para quem cuida das horas, e só enquanto vale", async () => {
  const { n, empresa, m } = await cena(); const f = await novoGestor(empresa, "financeiro");
  assert.deepEqual(ok(await n.get(`${BASE}/${m.id}/codigo`)), { code: "123456" }); nega(await f.n.get(`${BASE}/${m.id}/codigo`), 403, "sem-permissao");
  assert.equal(ok(await f.n.get(`${BASE}/${m.id}`)).code, undefined); assert.equal(JSON.stringify(ok(await f.n.get(BASE))).includes("123456"), false);
  adiantar(30 * HORA); nega(await n.get(`${BASE}/${m.id}/codigo`), 422, "codigo-encerrado");
});

/* Editar e cancelar */
test("editar: vagas acertam o saldo, nunca abaixo de quem reservou, e quem espera é avisado", async () => {
  const { n, u, m, a } = await cena({ modo: "saldo", saldo: 10000 }); const espera = await novoAutonomo();
  await M.ListaPessoa.create({ contaId: espera.conta.id, missaoId: m.id, tipo: "avise" });
  const url = `${BASE}/${m.id}`;
  assert.equal(ok(await n.patch(url, { seats: 2, notes: "Novo" })).seats, 2); assert.equal(await saldoDe(u.id), 2000);
  assert.deepEqual(await titulos({ contaId: espera.conta.id }), ["Abriu um lugar"]);
  ok(await n.patch(url, { seats: 2 })); assert.equal(await saldoDe(u.id), 2000);
  nega(await n.patch(url, { seats: 3 }), 422, "saldo-insuficiente"); assert.equal((await m.reload()).vagas, 2);
  ok(await n.patch(url, { seats: 1 })); assert.equal(await saldoDe(u.id), 10000); ok(await n.patch(url, { seats: 2 })); assert.equal(await saldoDe(u.id), 2000);
  const b = await novoAutonomo(); await M.Participacao.create({ missaoId: m.id, contaId: b.conta.id, situacao: "reservada" });
  nega(await n.patch(url, { seats: 1 }), 422, "vagas"); nega(await n.patch(url, {}), 400, "dado-invalido"); nega(await n.patch(url, { start: 9 }), 400, "dado-invalido");
  assert(a); adiantar(25 * HORA); nega(await n.patch(url, { notes: "x" }), 422, "ja-comecou");
});
test("cancelar: devolve o saldo uma vez, avisa todos e fica guardada", async () => {
  const { n, u, m, a, p } = await cena({ modo: "saldo", vagas: 3 }); const url = `${BASE}/${m.id}`;
  const rs = await Promise.all([n.delete(url), n.delete(url)]); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 422]);
  assert.equal(await saldoDe(u.id), 24000); assert.deepEqual(await titulos({ contaId: a.conta.id }), ["A loja cancelou a missão"]);
  assert.equal(ok(await n.get(url)).canceled, true); nega(await n.post(`${p}/entrada`), 422, "missao-cancelada"); nega(await n.patch(url, { seats: 5 }), 422, "missao-cancelada");
});
test("cancelar: a barrada que já voltou para o saldo não volta de novo; com gente na loja, não cancela", async () => {
  const c = await cena({ modo: "saldo", vagas: 2, emHoras: 0.3, situacao: "barrada", campos: { negada: { stage: "loja" } } });
  ok(await c.n.post(`${c.p}/negada/resposta`, { ok: true })); assert.equal(await saldoDe(c.u.id), 8000);
  ok(await c.n.delete(`${BASE}/${c.m.id}`)); assert.equal(await saldoDe(c.u.id), 16000);
  const d = await cena({ emHoras: 0.3 }); ok(await d.n.post(`${d.p}/entrada`)); nega(await d.n.delete(`${BASE}/${d.m.id}`), 422, "ja-comecou");
});

/* Horas */
test("confirmar horas: conta no servidor, devolve a sobra e não repete", async () => {
  const { n, u, a, m, p } = await cena({ modo: "saldo", emHoras: -10, situacao: "finalizada", campos: (x) => ({ entradaEm: x.inicioEm, saidaEm: depois(x, 3) }) });
  const rs = await Promise.all([n.post(`${p}/horas/confirmar`), n.post(`${p}/horas/confirmar`)]); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 422]);
  const eu = ok(await n.get(`${BASE}/${m.id}`)).people[0]; assert.deepEqual([eu.hoursOk, eu.value, eu.foto], [true, 60, ""]);
  assert.equal(await saldoDe(u.id), 2000); assert.equal((await M.Ganho.findOne()).centavos, 6000); assert.deepEqual(await titulos({ contaId: a.conta.id }), ["A loja confirmou suas horas"]);
});
test("confirmar a equipe inteira: tudo ou nada, e quem já estava confirmado não atrapalha", async () => {
  const { n, empresa, unidades: [u] } = await novaEmpresa(); const [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()];
  const m = await novaMissao({ empresa, unidade: u, emHoras: -10, vagas: 3, pessoas: [[a.conta, "finalizada"], [b.conta, "finalizada"], [c.conta, "confirmada"]] });
  const url = `${BASE}/${m.id}/horas/confirmar`, todos = [a, b, c].map((x) => x.conta.id);
  nega(await n.post(url, { pessoas: todos }), 422, "situacao"); assert.equal(await M.Ganho.count(), 0);
  ok(await n.post(`${BASE}/${m.id}/pessoas/${todos[0]}/horas/confirmar`)); ok(await n.post(url, { pessoas: todos.slice(0, 2) })); assert.equal(await M.Ganho.count(), 2);
  nega(await n.post(url, { pessoas: [] }), 400, "dado-invalido"); nega(await n.post(url, { pessoas: [randomUUID()] }), 404, "nao-existe");
});
test("informar horários: quem não fez check-in, dentro do combinado", async () => {
  const { n, u, m, p } = await cena({ modo: "saldo", emHoras: -10 }); const t = (h) => relogio(depois(m, h)); const url = `${p}/horas/informar`;
  nega(await n.post(url, { from: t(0), to: t(5) }), 422, "horario"); nega(await n.post(url, { from: t(1), to: t(1) }), 422, "horario"); nega(await n.post(url, { from: t(5), to: t(6) }), 422, "horario"); nega(await n.post(url, { from: "25:00", to: "26:00" }), 400, "dado-invalido");
  const eu = ok(await n.post(url, { from: t(1), to: t(3) })).people[0];
  assert.deepEqual([eu.status, eu.hoursOk, eu.value, eu.byStore, Math.round((eu.out - eu.in) * 60) / 60], ["finalizada", true, 40, true, 2]); assert.equal(await saldoDe(u.id), 4000);
  nega(await n.post(url, { from: t(1), to: t(3) }), 422, "situacao");
  const d = await cena({ emHoras: -1 }); nega(await d.n.post(`${d.p}/horas/informar`, { from: "08:00", to: "09:00" }), 422, "nao-terminou");
});
test("informar horários de missão que vira a noite, com hora extra", async () => {
  const e = await novaEmpresa(); const [u] = e.unidades; const a = await novoAutonomo();
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(u, { start: 22, hours: 4, seats: 1 })), 201); await M.Participacao.create({ missaoId: id, contaId: a.conta.id, situacao: "presente", extraMin: 60, extraEstado: "aceita" });
  adiantar(5 * 24 * HORA); const eu = ok(await e.n.post(`${BASE}/${id}/pessoas/${a.conta.id}/horas/informar`, { from: "22:00", to: "03:00" })).people[0];
  assert.deepEqual([eu.in, eu.out, eu.value], [22, 27, 100]);
  const { ids: [id2] } = ok(await e.n.post(BASE, pedido(u, { start: 22, hours: 4, seats: 1 })), 201); await M.Participacao.create({ missaoId: id2, contaId: a.conta.id, situacao: "confirmada" });
  adiantar(5 * 24 * HORA); assert.equal(ok(await e.n.post(`${BASE}/${id2}/pessoas/${a.conta.id}/horas/informar`, { from: "00:30", to: "02:00" })).people[0].in, 24.5);
});
test("propor outro horário sobre o que o relógio registrou", async () => {
  const { n, a, m, p } = await cena({ emHoras: -10, situacao: "finalizada", campos: (x) => ({ entradaEm: depois(x, -0.2), saidaEm: depois(x, 4) }) }); const t = (h) => relogio(depois(m, h)); const url = `${p}/horas/propor`;
  nega(await n.post(url, { from: t(0), to: t(4) }), 422, "horario"); nega(await n.post(url, { from: t(0), to: t(4.5) }), 422, "horario"); nega(await n.post(url, { to: t(3) }), 400, "dado-invalido");
  const { issue, status } = ok(await n.post(url, { from: t(0), to: t(3), text: "Saiu antes" })).people[0];
  assert.equal(status, "analise"); assert.deepEqual(issue, { on: hoje(), kind: "horario", from: t(0), to: t(4), hours: 4, reason: "loja", text: "Saiu antes", offer: { hours: 3, from: t(0), to: t(3) }, stage: "outro" });
  assert.deepEqual(await titulos({ contaId: a.conta.id }), ["A loja informou outro horário"]);
  nega(await n.post(url, { from: t(0), to: t(2) }), 422, "situacao"); nega(await n.post(`${p}/horarios/aceitar`), 422, "situacao"); nega(await n.post(`${p}/horas/confirmar`), 422, "situacao");
});
test("o que a pessoa informou: a loja aceita ou diz outra saída", async () => {
  const acerto = (m, stage = "loja") => ({ kind: "saida", from: relogio(m.inicioEm), to: relogio(depois(m, 4)), hours: 4, reason: "codigo", text: "x", on: hoje(), stage });
  const c = await cena({ emHoras: -10, situacao: "analise", campos: (m) => ({ acerto: acerto(m) }) });
  const v = ok(await c.n.post(`${c.p}/horarios/aceitar`)).people[0]; assert.deepEqual([v.status, v.value, v.hoursOk], ["finalizada", 80, true]);
  const d = await cena({ emHoras: -10, situacao: "analise", campos: (m) => ({ acerto: acerto(m) }) });
  nega(await d.n.post(`${d.p}/horas/propor`, { to: relogio(depois(d.m, 4)) }), 422, "horario");
  const i = ok(await d.n.post(`${d.p}/horas/propor`, { from: "03:00", to: relogio(depois(d.m, 2)) })).people[0].issue;
  assert.deepEqual([i.stage, i.offer, i.from, i.reason], ["outro", { hours: 2, to: relogio(depois(d.m, 2)) }, relogio(d.m.inicioEm), "codigo"]);
});

/* Falta */
test("falta: suspende 24 h, 72 h e 7 dias, devolve o saldo; desfazer e refazer lança cada vez", async () => {
  const { n, empresa, u, a, p } = await cena({ modo: "saldo", emHoras: -1 }); const falta = `${p}/falta`;
  assert.equal(ok(await n.post(falta)).people[0].was, "confirmada"); assert.equal(await saldoDe(u.id), 8000);
  assert.equal((await suspensaoAtiva(a.conta.id)).ate, daqui(1)); nega(await n.post(falta), 422, "situacao");
  const v = ok(await n.delete(falta)).people[0]; assert.deepEqual([v.status, v.was], ["confirmada", undefined]); assert.equal(await saldoDe(u.id), 0); assert.equal(await suspensaoAtiva(a.conta.id), null);
  nega(await n.delete(falta), 422, "situacao");
  ok(await n.post(falta)); assert.equal(await saldoDe(u.id), 8000); assert.equal((await suspensaoAtiva(a.conta.id)).ate, daqui(1), "a desfeita não conta");
  for (const dias of [3, 7, 7]) { const m = await novaMissao({ empresa, unidade: u, emHoras: -1, pessoas: [[a.conta, "confirmada"]] }); ok(await n.post(`${BASE}/${m.id}/pessoas/${a.conta.id}/falta`)); assert.equal((await suspensaoAtiva(a.conta.id)).ate, daqui(dias)); }
  ok(await n.delete(falta)); assert.equal((await suspensaoAtiva(a.conta.id)).ate, daqui(7), "a suspensão das outras faltas continua");
  assert.equal((await titulos({ contaId: a.conta.id })).filter((t) => t === "A loja desfez a falta").length, 2);
});
test("desfazer a falta não é recusado por falta de saldo, e falta antiga não aumenta a suspensão", async () => {
  const { n, empresa, u, a, p } = await cena({ modo: "saldo", emHoras: -1 });
  await novaMissao({ empresa, unidade: u, emHoras: -24 * 32, pessoas: [[a.conta, "falta"]] });
  ok(await n.post(`${p}/falta`)); assert.equal((await suspensaoAtiva(a.conta.id)).ate, daqui(1));
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "missao", centavos: -8000, texto: "gasto", chave: "g" }, t));
  ok(await n.delete(`${p}/falta`)); assert.equal(await saldoDe(u.id), -8000);
});
test("falta: espera o início e o atraso que a pessoa avisou; quem entrou não tem falta", async () => {
  const c = await cena({ emHoras: 0.2, campos: { atrasoMin: 30 } }); nega(await c.n.post(`${c.p}/falta`), 422, "nao-comecou");
  adiantar(0.4 * HORA); nega(await c.n.post(`${c.p}/falta`), 422, "atraso-avisado"); adiantar(0.4 * HORA); ok(await c.n.post(`${c.p}/falta`));
  const d = await cena({ emHoras: -1, situacao: "presente" }); nega(await d.n.post(`${d.p}/falta`), 422, "situacao");
});
test("duas lojas registram falta da mesma pessoa ao mesmo tempo: uma conta a outra", async () => {
  const a = await novoAutonomo(); const lojas = [await novaEmpresa(), await novaEmpresa()];
  const urls = []; for (const l of lojas) { const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -1, pessoas: [[a.conta, "confirmada"]] }); urls.push(`${BASE}/${m.id}/pessoas/${a.conta.id}/falta`); }
  (await Promise.all(lojas.map((l, i) => l.n.post(urls[i])))).forEach((r) => ok(r));
  assert.deepEqual((await M.Suspensao.findAll({ order: ["ate"] })).map((s) => s.ate), [daqui(1), daqui(3)]);
});

/* Durante a missão */
test("entrada e saída pela loja, com a hora do celular", async () => {
  const { n, a, m, p } = await cena({ emHoras: 1 }); nega(await n.post(`${p}/entrada`), 422, "fora-da-hora"); nega(await n.post(`${p}/saida`), 422, "situacao");
  adiantar(1.5 * HORA); const em = new Date(agora() - 0.25 * HORA);
  const e = ok(await n.post(`${p}/entrada`, undefined, { "x-feito-em": em.toISOString() })).people[0]; assert.deepEqual([e.status, e.byStore], ["presente", true]);
  assert(Math.abs((await parte(m, a.conta)).entradaEm - em) < 1000); assert.equal(Math.abs((await M.Historico.findOne()).informadoEm - em) < 1000, true); nega(await n.post(`${p}/entrada`), 422, "situacao");
  adiantar(2 * HORA); const s = ok(await n.post(`${p}/saida`)).people[0]; assert.equal(s.status, "finalizada"); assert(s.out > s.in);
  assert.deepEqual(await titulos({ contaId: a.conta.id }), ["A loja liberou sua entrada", "A loja registrou sua saída"]);
  const d = await cena({ emHoras: -10, situacao: "presente" }); nega(await d.n.post(`${d.p}/saida`), 422, "fora-da-hora");
  const f = await cena({ emHoras: -10 }); nega(await f.n.post(`${f.p}/entrada`), 422, "fora-da-hora");
});
test("hora extra: até 2 h, uma vez, com saldo", async () => {
  const c = await cena({ modo: "saldo", saldo: 3000, emHoras: -1, situacao: "presente", campos: (m) => ({ entradaEm: m.inicioEm }) }); const url = `${c.p}/extra`;
  nega(await c.n.post(url, { hours: 2.5 }), 422, "extra-demais"); nega(await c.n.post(url, { hours: 0.7 }), 400, "dado-invalido"); nega(await c.n.post(url, { hours: 2 }), 422, "saldo-insuficiente");
  assert.deepEqual(ok(await c.n.post(url, { hours: 1.5 })).people[0].extra, { hours: 1.5, stage: "pedida" }); assert.equal(await saldoDe(c.u.id), 3000, "só sai quando a pessoa aceita");
  nega(await c.n.post(url, { hours: 1 }), 422, "extra-pedida"); assert.deepEqual((await M.Evento.findAll()).map((e) => e.tipo), ["maisTempo"]);
  const d = await cena({ emHoras: -1 }); nega(await d.n.post(`${d.p}/extra`, { hours: 1 }), 422, "situacao");
});
test("entrada negada: confirmar devolve o saldo; discordar manda para a equipe", async () => {
  const campos = { negada: { reason: "cheio", text: "", on: hoje(), stage: "loja" } };
  const c = await cena({ modo: "saldo", emHoras: -1, situacao: "barrada", campos }); assert.equal(ok(await c.n.post(`${c.p}/negada/resposta`, { ok: true })).people[0].denied.stage, "certa");
  assert.equal(await saldoDe(c.u.id), 8000); nega(await c.n.post(`${c.p}/negada/resposta`, { ok: false }), 422, "situacao");
  const d = await cena({ modo: "saldo", emHoras: -1, situacao: "barrada", campos }); assert.equal(ok(await d.n.post(`${d.p}/negada/resposta`, { ok: false })).people[0].denied.stage, "revisao"); assert.equal(await saldoDe(d.u.id), 0);
});
test("avaliar: motivo na nota baixa, uma vez só, e a mesma chave repete a resposta", async () => {
  const { n, p } = await cena({ emHoras: -10, situacao: "finalizada" }); const url = `${p}/avaliacao`;
  nega(await n.post(url, { stars: 0 }), 400, "dado-invalido"); const r = await n.post(url, { stars: 3, text: "ruim" }); nega(r, 400, "dado-invalido"); assert.equal(r.corpo.message, "Com 3 estrelas ou menos, conte o motivo.");
  const k = chave(); const a = ok(await n.post(url, { stars: 5, text: "Ótimo" }, k)); assert.deepEqual([a.people[0].rating, a.people[0].ratingText], [5, "Ótimo"]); assert.deepEqual(ok(await n.post(url, { stars: 5, text: "Ótimo" }, k)), a);
  nega(await n.post(url, { stars: 1, text: "mudei de ideia" }), 422, "ja-avaliou");
});
test("toda ação da equipe pede papel e alcance", async () => {
  const { empresa, p, m } = await cena({ emHoras: -1 }); const f = await novoGestor(empresa, "financeiro"), outra = await novaEmpresa(), aut = await novoAutonomo();
  const vila = await M.Unidade.create({ empresaId: empresa.id, nome: "Vila", endereco: "Rua" }); const g = await novoGestor(empresa, "gerente", vila.id);
  const corpos = { "horas/confirmar": undefined, "horas/informar": { from: "08:00", to: "09:00" }, "horas/propor": { from: "08:00", to: "09:00" }, "horarios/aceitar": undefined, falta: undefined, entrada: undefined, saida: undefined, extra: { hours: 1 }, "negada/resposta": { ok: true }, avaliacao: { stars: 5 } };
  for (const [acao, corpo] of Object.entries(corpos)) {
    nega(await f.n.post(`${p}/${acao}`, corpo), 403, "sem-permissao"); nega(await g.n.post(`${p}/${acao}`, corpo), 404, "nao-existe"); nega(await outra.n.post(`${p}/${acao}`, corpo), 404, "nao-existe"); nega(await aut.n.post(`${p}/${acao}`, corpo), 401, "sem-sessao");
  }
  nega(await f.n.delete(`${BASE}/${m.id}`), 403, "sem-permissao"); nega(await g.n.delete(`${BASE}/${m.id}`), 404, "nao-existe"); nega(await f.n.patch(`${BASE}/${m.id}`, { seats: 2 }), 403, "sem-permissao");
  assert.equal(await M.Historico.count(), 0);
});

/* Modelos e pessoas */
test("modelos: guarda, não repete, apaga e não vaza para outra empresa", async () => {
  const { n, empresa, unidades: [u] } = await novaEmpresa(); const outra = await novaEmpresa(); const url = "/v1/empresa/modelos";
  const { days, ...forma } = pedido(u, { rating: 4, trainings: ["higiene"], notes: "Oi" }); assert(days);
  const a = ok(await n.post(url, forma), 201), b = ok(await n.post(url, forma), 201); assert.equal(a.id, b.id); assert.equal(a.contact, "");
  const c = ok(await n.post(url, { ...forma, seats: 5 }), 201); assert.deepEqual(ok(await n.get(url)).itens.map((m) => m.id), [c.id, a.id]);
  nega(await n.post(url, { ...forma, unit: outra.unidades[0].id }), 404, "nao-existe"); nega(await n.post(url, { ...forma, hours: 10 }), 400, "dado-invalido"); nega(await outra.n.delete(`${url}/${a.id}`), 404, "nao-existe");
  nega(await (await novoGestor(empresa, "financeiro")).n.get(url), 403, "sem-permissao");
  assert.equal((await n.delete(`${url}/${a.id}`)).status, 204); assert.equal(ok(await n.get(url)).total, 1);
});
test("pessoas: quem veio, favoritos, bloqueados e busca", async () => {
  const { n, empresa, unidades: [u] } = await novaEmpresa(); const [a, b, c] = [await novoAutonomo({ nome: "Átila Reis" }), await novoAutonomo({ nome: "Bia Campos" }), await novoAutonomo({ nome: "Caio Lima" })];
  const m1 = await novaMissao({ empresa, unidade: u, emHoras: -72, vagas: 3, pessoas: [[a.conta, "finalizada"], [b.conta, "finalizada"], [c.conta, "confirmada"]] }); const m2 = await novaMissao({ empresa, unidade: u, emHoras: -48, pessoas: [[a.conta, "analise", { acerto: { hours: 1 } }]] }); assert(m1);
  const lista = async (q) => ok(await n.get(`/v1/empresa/pessoas?${q}`)).itens.map((p) => p.name);
  assert.deepEqual(await lista("tipo=vieram"), ["Átila Reis", "Bia Campos"]); assert.deepEqual(await lista("tipo=vieram&busca=atila"), ["Átila Reis"]);
  const [ati] = ok(await n.get("/v1/empresa/pessoas?tipo=vieram")).itens; assert.deepEqual([ati.times, ati.last], [2, m2.dia]);
  const fav = `/v1/empresa/favoritos/${a.conta.id}`, blo = `/v1/empresa/bloqueados/${a.conta.id}`;
  ok(await n.put(fav)); assert.equal(ok(await n.put(fav)).favorite, true); assert.deepEqual(await lista("tipo=favoritos"), ["Átila Reis"]); assert.equal(await M.Relacao.count(), 1);
  assert.deepEqual(ok(await n.put(blo)), { id: a.conta.id, favorite: false, blocked: true }); ok(await n.put(blo)); nega(await n.put(fav), 422, "bloqueada");
  assert.deepEqual([await lista("tipo=favoritos"), await lista("tipo=bloqueados"), await lista("tipo=vieram")], [[], ["Átila Reis"], ["Bia Campos"]]);
  ok(await n.delete(blo)); assert.equal(ok(await n.delete(blo)).blocked, false); assert.equal((await parte(m2, a.conta)).situacao, "analise");
  const estranho = await novoAutonomo(); nega(await n.put(`/v1/empresa/favoritos/${estranho.conta.id}`), 404, "nao-existe"); nega(await n.get(`/v1/empresa/pessoas/${estranho.conta.id}`), 404, "nao-existe");
  const g = await novoGestor(empresa, "gerente"); ok(await g.n.put(fav)); nega(await g.n.put(blo), 403, "sem-permissao"); assert.equal(await M.Evento.count(), 0, "a pessoa não fica sabendo");
  assert.equal(ok(await n.get("/v1/empresa/pessoas?tipo=vieram&limite=1")).proximo, "1");
});
test("perfil da pessoa: trabalho e avaliações, nunca dado pessoal", async () => {
  const { n, empresa, unidades: [u, vila] } = await novaEmpresa({ unidades: ["Centro", "Vila"] }); const outra = await novaEmpresa(); const a = await novoAutonomo({ endereco: "Rua Secreta, 1", contatoNome: "Mãe" }); await a.conta.update({ celular: "11999998888" });
  await novaMissao({ empresa, unidade: u, emHoras: -48, pessoas: [[a.conta, "finalizada", { notaPessoa: 4, notaPessoaTexto: "Bom" }]] }); await novaMissao({ empresa: outra.empresa, unidade: outra.unidades[0], emHoras: -72, pessoas: [[a.conta, "finalizada", { notaPessoa: 5 }]] });
  await M.CursoFeito.create({ contaId: a.conta.id, curso: "caixa" });
  const c = ok(await n.get(`/v1/empresa/pessoas/${a.conta.id}`)); assert.deepEqual([c.here, c.done, c.rating, c.presence, c.trainings, c.reviews.length, c.reviewsTotal], [1, 2, 4.5, 100, ["caixa"], 2, 2]);
  for (const v of ["52998224725", "Secreta", "Mãe", "99999", a.conta.email]) assert(!JSON.stringify(c).includes(v), v);
  nega(await (await novoGestor(empresa, "gerente", vila.id)).n.get(`/v1/empresa/pessoas/${a.conta.id}`), 404, "nao-existe");
});

/* Equipe do Ponto União */
const motivo = "Conferimos com os dois lados.";
test("equipe: horas em disputa, com a palavra de cada lado", async () => {
  const eq = await novaEquipe(); const url = "/v1/equipe/missoes/horas";
  const nova = (campos = {}) => cena({ modo: "saldo", emHoras: -10, situacao: "analise", campos: (m) => ({ acerto: { kind: "horario", from: relogio(m.inicioEm), to: relogio(depois(m, 4)), hours: 4, offer: { hours: 2, from: relogio(m.inicioEm), to: relogio(depois(m, 2)) }, stage: "revisao", ...campos } }) });
  const c = await nova(); const id = (await parte(c.m, c.a.conta)).id; const l = ok(await eq.n.get(url)); assert.deepEqual([l.total, l.itens[0].id, l.itens[0].person.name], [1, id, c.a.autonomo.nome]);
  assert.equal(ok(await eq.n.get(`/v1/equipe/missoes/casos/${id}`)).mission.code, undefined);
  nega(await eq.n.post(`${url}/${id}/decisao`, { decisao: "loja", motivo: "curto" }), 400, "dado-invalido"); nega(await c.n.post(`${url}/${id}/decisao`, { decisao: "loja", motivo }), 401, "sem-sessao");
  const rs = await Promise.all([1, 2].map(() => eq.n.post(`${url}/${id}/decisao`, { decisao: "loja", motivo }))); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 422]);
  assert.equal((await parte(c.m, c.a.conta)).valorCentavos, 4000); assert.equal(await saldoDe(c.u.id), 4000); assert.equal(ok(await eq.n.get(url)).total, 0);
  assert.deepEqual([(await titulos({ contaId: c.a.conta.id })).length, (await titulos({ empresaId: c.empresa.id })).length], [1, 1]); assert.equal((await M.Auditoria.findOne({ where: { acao: "horas.loja" } })).detalhe.motivo, motivo);
  const d = await nova(); ok(await eq.n.post(`${url}/${(await parte(d.m, d.a.conta)).id}/decisao`, { decisao: "pessoa", motivo })); assert.equal((await parte(d.m, d.a.conta)).valorCentavos, 8000);
  const e = await nova(); const eid = (await parte(e.m, e.a.conta)).id; nega(await eq.n.post(`${url}/${eid}/decisao`, { decisao: "outro", from: relogio(e.m.inicioEm), to: relogio(depois(e.m, 6)), motivo }), 422, "horario");
  ok(await eq.n.post(`${url}/${eid}/decisao`, { decisao: "outro", from: relogio(e.m.inicioEm), to: relogio(depois(e.m, 3)), motivo })); assert.equal((await parte(e.m, e.a.conta)).valorCentavos, 6000);
  nega(await eq.n.post(`${url}/${randomUUID()}/decisao`, { decisao: "loja", motivo }), 404, "nao-existe");
});
test("equipe: entrada negada vira certa ou falta", async () => {
  const eq = await novaEquipe(); const url = "/v1/equipe/missoes/negadas"; const nova = () => cena({ modo: "saldo", emHoras: -10, situacao: "barrada", campos: { negada: { reason: "cheio", stage: "revisao" } } });
  const c = await nova(); assert.equal(ok(await eq.n.get(url)).total, 1); ok(await eq.n.post(`${url}/${(await parte(c.m, c.a.conta)).id}/decisao`, { decisao: "certa", motivo }));
  assert.equal((await parte(c.m, c.a.conta)).negada.stage, "certa"); assert.equal(await saldoDe(c.u.id), 8000); assert.equal(await suspensaoAtiva(c.a.conta.id), null);
  const d = await nova(); const id = (await parte(d.m, d.a.conta)).id; assert.equal(ok(await eq.n.post(`${url}/${id}/decisao`, { decisao: "falta", motivo })).status, "falta");
  assert.equal((await suspensaoAtiva(d.a.conta.id)).ate, daqui(1)); assert.equal(await saldoDe(d.u.id), 8000); nega(await eq.n.post(`${url}/${id}/decisao`, { decisao: "certa", motivo }), 422, "ja-decidido");
  assert.equal(ok(await eq.n.get(url)).total, 0);
});
test("equipe: justificativa aceita tira a falta; negada mantém a suspensão", async () => {
  const eq = await novaEquipe(); const url = "/v1/equipe/missoes/suspensoes"; const c = await cena({ modo: "saldo", emHoras: -1 }); ok(await c.n.post(`${c.p}/falta`));
  const s = await suspensaoAtiva(c.a.conta.id); nega(await eq.n.post(`${url}/${s.id}/decisao`, { decisao: "aceitar", motivo }), 422, "ja-decidido"); const justificar = async () => (await s.reload()).update({ justificativa: { reason: "saude", text: "", on: hoje() } });
  await justificar(); assert.equal(ok(await eq.n.get(url)).itens[0].caso.reason, "saude"); ok(await eq.n.post(`${url}/${s.id}/decisao`, { decisao: "negar", motivo }));
  assert.equal(ok(await eq.n.get(url)).total, 0); assert.equal((await suspensaoAtiva(c.a.conta.id)).justificativa, null); assert.equal((await M.Auditoria.findOne({ where: { acao: "suspensao.negar" } })).detalhe.justificativa.reason, "saude");
  await justificar(); nega(await eq.n.post(`${url}/${s.id}/decisao`, { decisao: "aceitar", motivo }), 422, "missao-aberta"); await c.m.update({ sobraEm: agora() });
  ok(await eq.n.post(`${url}/${s.id}/decisao`, { decisao: "aceitar", motivo })); assert.equal(await suspensaoAtiva(c.a.conta.id), null); assert.equal((await parte(c.m, c.a.conta)).situacao, "perdeu");
  assert.equal(await M.Historico.count({ where: { acao: "falta.justificada", para: "perdeu" } }), 1);
  const { presenca } = ok(await c.a.n.get("/v1/autonomo/reputacao")); assert.deepEqual([presenca.faltas, presenca.cancelamentos], [0, 0]);
  assert.equal(await saldoDe(c.u.id), 8000);
  nega(await c.n.delete(`${c.p}/falta`), 404, "nao-existe"); assert.deepEqual((await titulos({ contaId: c.a.conta.id })).slice(1), ["Sua justificativa não foi aceita", "Sua justificativa foi aceita"]);
});
test("equipe: fila grande anda por cursor", async () => {
  const eq = await novaEquipe(); const { empresa, unidades: [u] } = await novaEmpresa(); const a = await novoAutonomo();
  for (let i = 0; i < 7; i++) await novaMissao({ empresa, unidade: u, emHoras: -10 - i, pessoas: [[a.conta, "analise", { acerto: { stage: "revisao", hours: 1 } }]] });
  const vistos = new Set(); let cursor = ""; do { const l = ok(await eq.n.get(`/v1/equipe/missoes/horas?limite=3${cursor && `&cursor=${cursor}`}`)); assert.equal(l.total, 7); l.itens.forEach((i) => vistos.add(i.id)); cursor = l.proximo; } while (cursor); assert.equal(vistos.size, 7);
});
test("números do Início: gasto do mês, horas e nota", async () => {
  const { empresa, unidades: [u] } = await novaEmpresa(); const [a, b] = [await novoAutonomo(), await novoAutonomo()];
  const m = await novaMissao({ empresa, unidade: u, emHoras: -10, pessoas: [[a.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 5000, notaPessoa: 4 }], [b.conta, "finalizada", { notaPessoa: 5 }]] }); const f = await novaMissao({ empresa, unidade: u, emHoras: 2, pessoas: [[a.conta, "reservada"]] });
  const g = await gastoDoMes({ empresaId: empresa.id }, m.dia.slice(0, 7)); assert.equal(g.done, 130); if (f.dia.slice(0, 7) === m.dia.slice(0, 7)) assert.equal(g.booked, 80);
  const n = await numerosDaEmpresa({ empresaId: empresa.id }); assert.deepEqual([n.seats, n.taken, n.people, n.hours, n.rating], [2, 1, 2, 2.5, "4,5"]);
});
