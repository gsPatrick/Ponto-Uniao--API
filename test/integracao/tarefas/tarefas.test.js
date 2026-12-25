import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { avisarFim, confirmarSozinho, devolverSobras } from "../../../src/features/tarefas/fim-da-missao.service.js";
import { avisarVagas, lembrar, pedirPresenca } from "../../../src/features/tarefas/lembretes.service.js";
import { avisarLimites } from "../../../src/features/tarefas/limite-do-mes.service.js";
import { limpar as limparVelhos } from "../../../src/features/tarefas/limpeza.service.js";
import { tirarSemConfirmacao } from "../../../src/features/tarefas/sem-confirmacao.service.js";
import { avisarVagasPerto } from "../../../src/features/tarefas/vagas-perto.service.js";
import { avisarConvites, avisarDocumentos, encerrarSuspensoes } from "../../../src/features/tarefas/vencidos.service.js";
import { apagar, guardar, ler } from "../../../src/providers/armazenamento/index.js";
import { criarAgendador } from "../../../src/queues/agendador.js";
import { aCada, todaSemana, todoDia, todoMes } from "../../../src/queues/horarios.js";
import { iniciarFila, pararFila } from "../../../src/queues/index.js";
import { TAREFAS } from "../../../src/queues/tarefas.js";
import { cadaUm } from "../../../src/utils/cada-um.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos, novaEmpresa, novaMissao, novoAutonomo, somarDias, subir } from "../../apoio/index.js";

const { Arquivo, Cadastro, Documento, Evento, Gestor, ListaPessoa, Participacao, Suspensao, sequelize } = modelos;
const H = 36e5, HA_DIAS = (d) => new Date(Date.now() - d * 24 * H);
before(subir); after(async () => { await pararFila(); await descer(); });
beforeEach(async () => { await limpar(); await sequelize.query("DELETE FROM tarefas"); });
/** Duas cópias juntas e mais uma depois: o efeito tem de ser um só. */
const repetir = async (fn) => { await Promise.all([fn(), fn()]); await fn(); };
const titulos = async (onde) => (await Evento.findAll({ where: onde, order: [["em", "ASC"]] })).map((e) => e.titulo).sort();
const cena = async (extra) => { const e = await novaEmpresa(extra); return { ...e, unidade: e.unidades[0] }; };
const envelhecer = (p, quando) => sequelize.query("UPDATE participacoes SET criado_em = :quando WHERE id = :id", { replacements: { id: p.id, quando } });
const daMissao = (m) => Participacao.findOne({ where: { missaoId: m.id } });
const saldo = async (u) => Number((await sequelize.query("SELECT coalesce(sum(centavos), 0) AS s FROM movimentos WHERE unidade_id = :u", { replacements: { u: u.id } }))[0][0].s);

test("sem confirmação: perde o lugar uma vez, avisa os dois e quem espera", async () => {
  const { empresa, unidade } = await cena(); const [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()];
  const m = await novaMissao({ empresa, unidade, emHoras: 1.5, vagas: 2, pessoas: [[a.conta, "reservada"], [b.conta, "confirmada"]] }), cedo = await novaMissao({ empresa, unidade, emHoras: 2.5, pessoas: [[a.conta, "reservada"]] });
  await ListaPessoa.create({ contaId: c.conta.id, missaoId: m.id, tipo: "avise" }); await repetir(tirarSemConfirmacao);
  const s = Object.fromEntries((await Participacao.findAll({ where: { missaoId: m.id } })).map((p) => [p.contaId, p.situacao])); assert.deepEqual([s[a.conta.id], s[b.conta.id]], ["perdeu", "confirmada"]);
  assert.equal((await daMissao(cedo)).situacao, "reservada"); assert.deepEqual(await titulos({ contaId: a.conta.id }), ["Suas reservas estão suspensas"]); assert.deepEqual(await titulos({ contaId: c.conta.id }), ["Abriu um lugar"]);
  assert.equal((await titulos({ empresaId: empresa.id })).length, 1); assert.match((await titulos({ empresaId: empresa.id }))[0], /não confirmou$/);
});
test("presença às 12 h, lembrete no tempo escolhido e vaga em aberto", async () => {
  const { empresa, unidade } = await cena(); const [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()]; await a.conta.update({ preferencias: { antes: "12" } }); await c.conta.update({ preferencias: { antes: "1" } });
  const m = await novaMissao({ empresa, unidade, emHoras: 30, vagas: 4, criadoEm: HA_DIAS(3), pessoas: [[a.conta, "reservada"], [b.conta, "confirmada"], [c.conta, "confirmada"]] }); await sequelize.query("UPDATE missoes SET criado_em = now() - interval '3 days'");
  for (const p of await Participacao.findAll()) await envelhecer(p, HA_DIAS(2)); const tudo = async () => { await repetir(pedirPresenca); await repetir(lembrar); await repetir(avisarVagas); };
  await tudo(); assert.equal(await Evento.count(), 0); adiantar(8 * H); await tudo(); assert.deepEqual(await titulos({}), ["Ainda falta gente"]);
  adiantar(11 * H); await tudo(); assert.deepEqual(await titulos({ contaId: a.conta.id }), ["Confirme sua presença", "Sua missão começa em 11 horas"]); assert.deepEqual(await titulos({ contaId: b.conta.id }), []);
  adiantar(8.2 * H); await tudo(); assert.deepEqual(await titulos({ contaId: b.conta.id }), ["Sua missão começa em 3 horas"]); adiantar(2.3 * H); await tudo(); assert.match((await titulos({ contaId: c.conta.id })).join("|"), /^Sua missão começa em (29|30) minutos$/); // o início é arredondado para o minuto
  adiantar(1.5 * H); await Evento.destroy({ where: {} }); await tudo(); assert.equal(await Evento.count(), 0, "depois do início, nenhum destes sai"); assert(m);
});
test("lembrete: quem reservou já dentro do prazo não recebe", async () => {
  const { empresa, unidade } = await cena(); const a = await novoAutonomo(); await novaMissao({ empresa, unidade, emHoras: 2, pessoas: [[a.conta, "confirmada"]] }); await lembrar(); assert.equal(await Evento.count(), 0);
});
test("fim da missão: quem ficou sem registro, com a hora extra e o prazo para recuperar", async () => {
  const { empresa, unidade } = await cena(); const [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()];
  await novaMissao({ empresa, unidade, emHoras: -5, vagas: 3, pessoas: [[a.conta, "presente"], [b.conta, "confirmada"], [c.conta, "presente", { extraEstado: "aceita", extraMin: 120 }]] }); await novaMissao({ empresa, unidade, emHoras: -24 * 9, pessoas: [[a.conta, "presente"]] }); await novaMissao({ empresa, unidade, emHoras: -4.2, pessoas: [[b.conta, "presente"]] });
  await repetir(avisarFim); assert.deepEqual(await titulos({ contaId: a.conta.id }), ["Faltou o check-out"]); assert.deepEqual(await titulos({ contaId: b.conta.id }), ["Faltou o check-in"]); assert.deepEqual(await titulos({ contaId: c.conta.id }), []); assert.deepEqual(await titulos({ empresaId: empresa.id }), ["1 pessoa sem check-in e 1 sem check-out"]);
  adiantar(2 * H); await repetir(avisarFim); assert.deepEqual(await titulos({ contaId: c.conta.id }), ["Faltou o check-out"]); assert.equal((await titulos({ empresaId: empresa.id })).length, 3);
});
test("sobra da missão paga antes volta uma vez, e espera quem ainda não confirmou", async () => {
  const { empresa, unidade } = await cena(); const a = await novoAutonomo(); const m = await novaMissao({ empresa, unidade, emHoras: -6, vagas: 3, pagaAntes: true, pessoas: [[a.conta, "finalizada"]] });
  const espera = await novaMissao({ empresa, unidade, emHoras: -6, vagas: 2, pagaAntes: true, pessoas: [[a.conta, "reservada"]] }), comum = await novaMissao({ empresa, unidade, emHoras: -6 });
  await repetir(devolverSobras); assert.equal(await saldo(unidade), 16000); await Promise.all([m, espera, comum].map((x) => x.reload())); assert(m.sobraEm); assert.equal(espera.sobraEm, null); assert.equal(comum.sobraEm, null);
  await tirarSemConfirmacao(); await repetir(devolverSobras); assert.equal(await saldo(unidade), 32000);
});
test("horas confirmadas sozinhas só no prazo que a empresa escolheu", async () => {
  const campos = (h) => ({ entradaEm: new Date(Date.now() - h * H), saidaEm: new Date(Date.now() - (h - 4) * H) }); const a = await novoAutonomo();
  const um = await cena({ autoHoras: "24" }), nunca = await cena({ autoHoras: "nunca" }); const nova = (c, h) => novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: -h, pessoas: [[a.conta, "finalizada", campos(h)]] });
  const velha = await nova(um, 40), recente = await nova(um, 20), semAuto = await nova(nunca, 200); await repetir(confirmarSozinho);
  const p = await daMissao(velha); assert(p.horasOkEm); assert.equal(Number(p.valorCentavos), 8000); assert.equal((await daMissao(recente)).horasOkEm, null); assert.equal((await daMissao(semAuto)).horasOkEm, null);
  assert.equal((await sequelize.query("SELECT count(*)::int AS n FROM ganhos"))[0][0].n, 1); assert.deepEqual(await titulos({ contaId: a.conta.id }), ["Suas horas foram confirmadas"]);
});
test("suspensão, convite e documento vencidos", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo(), { empresa } = await cena(); const hoje = diaEm(agora());
  const s = (conta, ate) => Suspensao.create({ contaId: conta.id, desde: somarDias(hoje, -7), ate }); await s(a.conta, hoje); await s(b.conta, hoje); await s(b.conta, somarDias(hoje, 3)); await repetir(encerrarSuspensoes);
  assert.deepEqual(await titulos({ contaId: a.conta.id }), ["Suas reservas foram liberadas"]); assert.deepEqual(await titulos({ contaId: b.conta.id }), [], "outra ainda vale"); assert.equal(await Suspensao.count({ where: { encerradaEm: null } }), 1);
  const g = { empresaId: empresa.id, papel: "gerente", conviteHash: "x" }; await Gestor.create({ ...g, nome: "Lia", email: "lia@exemplo.com", conviteVenceEm: HA_DIAS(1) }); await Gestor.create({ ...g, nome: "Rui", email: "rui@exemplo.com", conviteHash: "y", conviteVenceEm: HA_DIAS(-1) });
  await repetir(avisarConvites); assert.deepEqual(await titulos({ empresaId: empresa.id }), ["O convite de Lia venceu"]);
  await Documento.create({ contaId: a.conta.id, tipo: "rg", pedido: true, ate: somarDias(hoje, 1) }); await Documento.create({ contaId: b.conta.id, tipo: "rg", pedido: true, situacao: "analise", ate: hoje }); await repetir(avisarDocumentos);
  assert.deepEqual(await titulos({ tipo: "evento", contaId: a.conta.id }), ["Falta enviar um documento", "Suas reservas foram liberadas"]); assert.deepEqual(await titulos({ contaId: b.conta.id }), []);
  const [ano, mes, d] = somarDias(hoje, 1).split("-"); assert(ano); assert.equal((await Evento.findOne({ where: { titulo: "Falta enviar um documento" } })).texto, `Envie até ${d}/${mes}, em Documentos e dados.`);
  adiantar(50 * H); await repetir(avisarDocumentos); assert((await titulos({ contaId: a.conta.id })).includes("O prazo do documento terminou"));
});
test("limite do mês avisa uma vez, sem valor no texto", async () => {
  const { empresa, unidade } = await cena({ limiteCentavos: 9000 }); await cena({ limiteCentavos: 9000 }); const a = await novoAutonomo(); await novaMissao({ empresa, unidade, emHoras: -1, pessoas: [[a.conta, "presente"]] });
  await repetir(avisarLimites); const e = await Evento.findAll(); assert.deepEqual(e.map((x) => [x.titulo, x.empresaId, x.permissao]), [["Perto do limite do mês", empresa.id, "dinheiro"]]); assert.doesNotMatch(e[0].texto, /\d/);
});
test("vaga perto: um aviso por dia, só para quem está perto e quer", async () => {
  const { empresa, unidade } = await cena(); const p = { latitude: -23.55, longitude: -46.63 }; const [a, longe, naoQuer] = [await novoAutonomo(p), await novoAutonomo({ latitude: -3.1, longitude: -60 }), await novoAutonomo(p)]; await novoAutonomo(); await naoQuer.conta.update({ preferencias: { perto: false } });
  await novaMissao({ empresa, unidade, ...p }); await novaMissao({ empresa, unidade, emHoras: 50, ...p }); await repetir(avisarVagasPerto);
  assert.deepEqual((await Evento.findAll()).map((e) => [e.titulo, e.contaId]), [["Missão perto de você", a.conta.id]]); assert(longe);
});
test("limpeza: tira o que venceu e nunca o arquivo em uso", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo(), velho = HA_DIAS(3); const arquivo = async (conta, papel, situacao, quando = velho) => { const x = await Arquivo.create({ contaId: conta.id, papel, mime: "image/png", situacao }); await guardar(x.id, Buffer.from(papel)); await sequelize.query("UPDATE arquivos SET atualizado_em = :quando WHERE id = :id", { replacements: { id: x.id, quando } }); return x; };
  const somem = [await arquivo(a.conta, "frente", "esperando"), await arquivo(a.conta, "frente", "trocado")], ficam = [await arquivo(a.conta, "frente", "pronto", HA_DIAS(400)), await arquivo(a.conta, "verso", "esperando", new Date()), await arquivo(a.conta, "rg", "trocado")];
  await Documento.create({ contaId: a.conta.id, tipo: "rg", arquivoId: ficam[2].id });
  const rascunho = await arquivo(b.conta, "selfie", "pronto"), foto = await arquivo(b.conta, "foto", "pronto"); const c = await Cadastro.create({ contaId: b.conta.id, tipo: "autonomo", status: "dados", max: 3 }); c.dados = { nome: "Bia" }; await c.save(); const pronto = await Cadastro.create({ contaId: a.conta.id, tipo: "autonomo", status: "analise", max: 5 }); pronto.dados = { nome: "Ana" }; await pronto.save(); await sequelize.query("UPDATE cadastros SET atualizado_em = now() - interval '200 days'");
  await sequelize.query("INSERT INTO limites (chave, quantos, ate) VALUES ('velho', 1, :antes), ('novo', 1, :depois)", { replacements: { antes: HA_DIAS(2), depois: HA_DIAS(-1) } }); await repetir(limparVelhos);
  const existem = (await Arquivo.findAll()).map((x) => x.id).sort(); assert.deepEqual(existem, [...ficam, foto].map((x) => x.id).sort()); for (const x of [...somem, rascunho]) await assert.rejects(ler(x.id)); for (const x of [...ficam, foto]) assert(await ler(x.id));
  await c.reload(); await pronto.reload(); assert.equal(c.dadosCifrados, null); assert(pronto.dadosCifrados); assert.deepEqual((await sequelize.query("SELECT chave FROM limites"))[0], [{ chave: "novo" }]); for (const x of [...ficam, foto]) await apagar(x.id);
});
test("um item com erro não impede os outros", async () => {
  const feitos = []; await assert.rejects(cadaUm([1, 2, 3], async (n) => { if (n === 2) throw new Error("ruim"); feitos.push(n); }), /1 de 3 falharam.*ruim/); assert.deepEqual(feitos.sort(), [1, 3]);
});

test("horários: última hora marcada, em Brasília", () => {
  const em = (f, s) => f(new Date(s)).toISOString();
  assert.equal(em(aCada(60), "2026-12-24T12:00:59Z"), "2026-12-24T12:00:00.000Z"); assert.equal(em(todoDia(9), "2026-12-24T11:59:00Z"), "2026-12-23T12:00:00.000Z"); assert.equal(em(todoDia(9), "2026-12-24T12:00:00Z"), "2026-12-24T12:00:00.000Z");
  assert.equal(em(todaSemana(5, 6), "2026-12-25T08:59:00Z"), "2026-12-18T09:00:00.000Z"); assert.equal(em(todaSemana(5, 6), "2026-12-25T09:00:00Z"), "2026-12-25T09:00:00.000Z"); assert.equal(em(todoMes(4), "2027-01-01T06:00:00Z"), "2026-12-01T07:00:00.000Z"); assert.equal(em(todoMes(4), "2027-01-20T06:00:00Z"), "2027-01-01T07:00:00.000Z");
});
test("agendador: duas cópias fazem uma vez, erro não derruba, e tenta de novo", async () => {
  adiantar(new Date("2030-01-16T12:00:00-03:00") - agora()); // longe das 3h: perto delas, os 6 minutos daqui a pouco viravam o dia da tarefa
  const conta = { a: 0, b: 0, c: 0, d: 0 }; let ruim = true; const dorme = () => new Promise((r) => setTimeout(r, 80));
  const lista = [{ grupo: "x", nome: "a", quando: todoDia(3), fazer: async () => { conta.a += 1; await dorme(); if (ruim) throw new Error("caiu"); } }, { grupo: "x", nome: "b", quando: todoDia(3), fazer: async () => { conta.b += 1; } }, { grupo: "y", nome: "c", quando: todoDia(3), fazer: async () => { conta.c += 1; return { falhas: ruim ? 2 : 0 }; } }, { grupo: "z", nome: "d", quando: todoDia(3), livre: true, fazer: async () => { conta.d += 1; } }];
  const um = criarAgendador(lista), dois = criarAgendador(lista); await Promise.all([um.rodar(), dois.rodar(), um.rodar()]); await um.rodar(); assert.deepEqual(conta, { a: 1, b: 1, c: 1, d: 2 });
  const linhas = (await sequelize.query("SELECT nome, ok, erro FROM tarefas ORDER BY nome"))[0]; assert.deepEqual(linhas, [{ nome: "a", ok: false, erro: "Error: caiu" }, { nome: "b", ok: true, erro: "" }, { nome: "c", ok: false, erro: "2 falharam." }]);
  ruim = false; adiantar(6 * 6e4); await um.rodar(); assert.equal(conta.a, 2); assert.equal(conta.c, 2); assert.equal(conta.b, 1); adiantar(3 * 24 * H); await dois.rodar(); assert.deepEqual(conta, { a: 3, b: 2, c: 3, d: 3 }, "três dias parada: faz uma vez");
  await Promise.all([um.parar(), dois.parar()]); const [[{ n }]] = await sequelize.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND database = (SELECT oid FROM pg_database WHERE datname = current_database())"); assert.equal(n, 0);
});
test("agendador: a conexão da trava cai e a próxima volta abre outra", async () => {
  let n = 0; const ag = criarAgendador([{ grupo: "x", nome: "e", quando: aCada(1), fazer: async () => { n += 1; } }]); await ag.rodar(); assert.equal(n, 1);
  await sequelize.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_advisory_unlock%' AND pid <> pg_backend_pid()"); await new Promise((r) => setTimeout(r, 100)); adiantar(5000); await ag.rodar(); adiantar(10000); await ag.rodar(); assert(n >= 2); await ag.parar();
});
test("a lista inteira roda de verdade, e a fila liga e desliga", async () => {
  assert.equal(new Set(TAREFAS.map((t) => t.nome)).size, TAREFAS.length); iniciarFila(); iniciarFila(); const t = Date.now(); let linhas = [];
  while (linhas.length < TAREFAS.filter((t) => !t.livre).length && Date.now() - t < 15000) { await new Promise((r) => setTimeout(r, 100)); linhas = (await sequelize.query("SELECT nome, ok, erro FROM tarefas"))[0]; }
  assert.equal(linhas.length, TAREFAS.filter((t) => !t.livre).length); assert.deepEqual(linhas.filter((l) => !l.ok), []); await pararFila(); await pararFila();
});
