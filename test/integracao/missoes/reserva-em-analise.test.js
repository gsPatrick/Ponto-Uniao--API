/** Documento trocado volta para análise: a reserva nova espera, a que já existe continua. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { abrirAlerta, travarPessoa } from "../../../src/features/alertas/alertas.service.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

const { Carteira, CursoFeito, Documento, Participacao } = modelos;
const M = "/v1/missoes", L = "/v1/autonomo/missoes";
before(subir); after(descer); beforeEach(limpar);
const cena = async () => { const e = await novaEmpresa(); return { empresa: e.empresa, unidade: e.unidades[0], a: await novoAutonomo() }; };
const doc = (a, tipo, situacao, extra) => Documento.create({ contaId: a.conta.id, tipo, situacao, pedido: false, motivo: "", enviadoEm: agora(), ...extra });
const carteira = (a, funcoes, situacao = "analise") => Carteira.create({ contaId: a.conta.id, funcoes, situacao, enviadaEm: agora(), ate: somarDias(diaEm(agora()), 3) });

for (const tipo of ["identidade", "selfie"]) test(`${tipo} em análise: a reserva nova espera, a antiga fica, e aprovado libera`, async () => {
  const c = await cena(), antiga = await novaMissao({ ...c, pessoas: [[c.a.conta, "reservada"]] }), m = await novaMissao({ ...c, emHoras: 60 }), d = await doc(c.a, tipo, "analise");
  const r = await c.a.n.post(`${M}/${m.id}/reserva`); assert.deepEqual([r.status, r.corpo.error, r.corpo.analise.doc, r.corpo.analise.recusado], [422, "documento-em-analise", tipo, false]); assert.match(r.corpo.message, /em análise/); assert.doesNotMatch(r.corpo.message, /erro|falh/i);
  const v = (await c.a.n.get(`${L}/${m.id}`)).corpo; assert.deepEqual([v.podeReservar, v.analise.doc], [false, tipo]);
  assert.equal((await Participacao.findOne({ where: { missaoId: antiga.id } })).situacao, "reservada"); assert.equal((await c.a.n.get(`${L}/${antiga.id}`)).corpo.analise, null);
  await d.update({ situacao: "falta", pedido: true }); assert.equal((await c.a.n.post(`${M}/${m.id}/reserva`)).corpo.error, "documento-recusado");
  await d.update({ situacao: "ok", pedido: false }); assert.equal((await c.a.n.post(`${M}/${m.id}/reserva`)).status, 201);
});
test("documento opcional em análise, ou só pedido e ainda não enviado, não impede", async () => {
  const c = await cena(); await doc(c.a, "endereco", "analise"); await doc(c.a, "identidade", "falta", { pedido: true, enviadoEm: null, ate: somarDias(diaEm(agora()), 5) });
  assert.equal((await c.a.n.post(`${M}/${(await novaMissao(c)).id}/reserva`)).status, 201);
});
test("documento de outra pessoa não impede", async () => {
  const c = await cena(); await doc(await novoAutonomo(), "identidade", "analise"); assert.equal((await c.a.n.post(`${M}/${(await novaMissao(c)).id}/reserva`)).status, 201);
});
test("carteira em análise: só espera a missão da função dela, e o curso feito libera", async () => {
  const c = await cena(); await carteira(c.a, ["padaria"]); const padaria = await novaMissao({ ...c, funcao: "padaria" }), caixa = await novaMissao({ ...c, emHoras: 60 }), higiene = await novaMissao({ ...c, funcao: "padaria", emHoras: 90, exige: { rating: 0, trainings: ["higiene"], seal: "" } });
  const r = await c.a.n.post(`${M}/${padaria.id}/reserva`); assert.deepEqual([r.corpo.error, r.corpo.analise.funcoes], ["carteira-em-analise", ["padaria"]]);
  assert.equal((await c.a.n.post(`${M}/${higiene.id}/reserva`)).corpo.error, "requisitos", "falta também um curso que a carteira não resolve");
  assert.equal((await c.a.n.post(`${M}/${caixa.id}/reserva`)).status, 201); await CursoFeito.create({ contaId: c.a.conta.id, curso: "padaria" }); assert.equal((await c.a.n.post(`${M}/${padaria.id}/reserva`)).status, 201);
});
test("carteira recusada: volta a pedir o curso", async () => {
  const c = await cena(); await carteira(c.a, ["padaria"], "recusada"); assert.equal((await c.a.n.post(`${M}/${(await novaMissao({ ...c, funcao: "padaria" })).id}/reserva`)).corpo.error, "requisitos");
});
const alertar = async (a) => { const { conta } = await novaEquipe(); return modelos.sequelize.transaction(async (t) => { await travarPessoa(a.conta.id, t); return abrirAlerta(conta, { contaId: a.conta.id, origem: "documento", alvo: a.conta.id, doc: "identidade", recusa: "suspeita", nota: "Conferir com a pessoa por telefone" }, "", t); }); };
test("conta em verificação: não reserva em função nenhuma, vê a lista, e a reserva feita segue até a entrada", async () => {
  const c = await cena(), feita = await novaMissao({ ...c, emHoras: 8, pessoas: [[c.a.conta, "reservada"]] }), m = await novaMissao({ ...c, emHoras: 60 }); await alertar(c.a);
  const r = await c.a.n.post(`${M}/${m.id}/reserva`); assert.deepEqual([r.status, r.corpo.error, r.corpo.message], [422, "conta-em-verificacao", "Sua conta está em verificação. Por enquanto não dá para reservar. Se precisar, fale com o suporte."]);
  const v = await c.a.n.get(`${L}/${m.id}`); assert.deepEqual([v.corpo.podeReservar, v.corpo.analise], [false, { tipo: "conta" }]);
  for (const x of [r, v, await c.a.n.get("/v1/autonomo/base")]) assert.doesNotMatch(JSON.stringify(x.corpo), /fraude|suspeit|por telefone/i);
  assert((await c.a.n.get(L)).corpo.itens.some((x) => x.id === m.id)); assert.equal((await c.a.n.post(`${M}/${feita.id}/presenca`)).status, 200);
});
test("com a regra desligada, o alerta não impede; ligar depois não muda o alerta antigo", async () => {
  const c = await cena(), m = await novaMissao(c); await trocarRegras({ FRAUDE_BLOQUEIA_CONTA: false }); await alertar(c.a); await trocarRegras({ FRAUDE_BLOQUEIA_CONTA: true });
  assert.equal((await c.a.n.post(`${M}/${m.id}/reserva`)).status, 201);
});
test("curso presencial no mesmo horário: diz qual é, e cancelada a inscrição a reserva entra", async () => {
  const c = await cena(), m = await novaMissao(c), dia = m.dia, turma = await modelos.Turma.create({ nome: "Curso de padaria", texto: "", lugar: "Centro", como: "", dia, inicioMin: m.inicioMin, duracaoMin: 60, inicioEm: m.inicioEm, fimEm: new Date(+m.inicioEm + 36e5), lugares: 5, regraVersao: 1 });
  const i = await modelos.TurmaInscricao.create({ turmaId: turma.id, contaId: c.a.conta.id, inscritaEm: agora(), regraVersao: 1 });
  const r = await c.a.n.post(`${M}/${m.id}/reserva`); assert.deepEqual([r.status, r.corpo.error, r.corpo.choqueTurma.name], [422, "horario-de-turma", "Curso de padaria"]);
  const v = (await c.a.n.get(`${L}/${m.id}`)).corpo; assert.deepEqual([v.podeReservar, v.choqueTurma.id], [false, turma.id]);
  await i.update({ situacao: "cancelada" }); assert.equal((await c.a.n.post(`${M}/${m.id}/reserva`)).status, 201);
});
test("hora extra que bate com a turma: a pessoa não aceita, e o pedido continua aberto", async () => {
  const c = await cena(), m = await novaMissao({ ...c, emHoras: -3, pessoas: [[c.a.conta, "presente", { entradaEm: agora(), extraMin: 60, extraEstado: "pedida" }]] });
  const turma = await modelos.Turma.create({ nome: "Curso de padaria", texto: "", lugar: "Centro", como: "", dia: m.dia, inicioMin: 0, duracaoMin: 60, inicioEm: m.fimEm, fimEm: new Date(+m.fimEm + 36e5), lugares: 5, regraVersao: 1 });
  await modelos.TurmaInscricao.create({ turmaId: turma.id, contaId: c.a.conta.id, inscritaEm: agora(), regraVersao: 1 });
  const r = await c.a.n.post(`${M}/${m.id}/extra/resposta`, { ok: true }); assert.deepEqual([r.status, r.corpo.error], [422, "horario-de-turma"], JSON.stringify(r.corpo)); assert.equal((await Participacao.findOne()).extraEstado, "pedida");
});
