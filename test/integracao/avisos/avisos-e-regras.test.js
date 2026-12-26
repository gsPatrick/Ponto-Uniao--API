/** Avisos de dinheiro e de suspensão, e a regra que vale em cada um quando o painel troca. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import * as prontos from "../../../src/features/avisos/avisos-prontos.service.js";
import { repasseNovo } from "../../../src/features/ganhos/repasse-previsto.service.js";
import { pedirPresenca } from "../../../src/features/tarefas/lembretes.service.js";
import { avisarSaldoBaixo } from "../../../src/features/tarefas/saldo-baixo.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos, novaEmpresa, novaMissao, novoAutonomo, novoGestor, subir, trocarRegras } from "../../apoio/index.js";

const { Evento, Participacao, sequelize } = modelos;
const H = 36e5;
before(subir); after(descer); beforeEach(limpar);
/** Duas cópias juntas e mais uma depois: o efeito tem de ser um só. */
const repetir = async (fn) => { await Promise.all([fn(), fn()]); await fn(); };
const cena = async () => { const e = await novaEmpresa(); return { ...e, unidade: e.unidades[0] }; };
const daMissao = (m) => Participacao.findOne({ where: { missaoId: m.id } });

test("dinheiro e suspensão: textos das regras novas, sem valor nem taxa", async () => {
  const { empresa, unidades: [unidade], n } = await novaEmpresa(); const a = await novoAutonomo(); const m = await novaMissao({ empresa, unidade, emHoras: 5 });
  const vai = (fazer) => sequelize.transaction(fazer); const ate = new Date("2026-12-26T17:30:00Z");
  await vai((t) => prontos.avisarPixFeito({ id: "r1", idExterno: "x1", contaId: a.conta.id, tipo: "semanal" }, t)); await vai((t) => prontos.avisarPixFeito({ id: "r2", idExterno: "x2", contaId: a.conta.id, tipo: "antecipado" }, t));
  await vai((t) => prontos.avisarPixDevolvido({ contaId: a.conta.id }, "r1:1", t));
  for (const por of ["falta", "sem-confirmar"]) for (let i = 0; i < 2; i++) await vai((t) => prontos.avisarSuspensao({ conta: a.conta.id, por, ate, missao: m, chave: por }, t));
  const dela = (await a.n.get("/v1/avisos")).corpo.itens.filter((x) => x.id.startsWith("e")), por = (k) => dela.filter((x) => x.kind === k);
  assert.deepEqual(dela.map((x) => x.kind).sort(), ["antecipacao", "pixVoltou", "suspensao", "suspensao"], "o Pix semanal já está no sino por outro caminho");
  assert.ok(por("suspensao").every((x) => x.text.startsWith("Operador de caixa, ") && x.text.endsWith("Você volta a reservar em 26/12, às 14h30."))); assert.ok(por("suspensao").some((x) => x.text.includes("Não conta como falta.")));
  assert.ok(!/R\$|%|taxa/i.test(JSON.stringify(dela)));
  const c = { id: "c1", empresaId: empresa.id, unidadeId: unidade.id };
  await vai((t) => prontos.avisarRecargaConfirmada(c, t)); await vai((t) => prontos.avisarRecargaRecusada(c, "", t));
  assert.deepEqual((await n.get("/v1/avisos")).corpo.itens.filter((x) => x.id.startsWith("e")).map((x) => x.title).sort(), ["A recarga não foi confirmada", "Saldo adicionado"]);
  const gerente = await novoGestor(empresa, "gerente"); assert.equal((await gerente.n.get("/v1/avisos")).corpo.itens.filter((x) => x.kind === "recarga").length, 0, "quem não cuida do dinheiro não recebe");
});
test("próximo Pix: o dia é o gravado em cada ganho, no sino e na cópia dos dados", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const a = await novoAutonomo(); const sai = async () => (await a.n.get("/v1/avisos")).corpo.itens.find((x) => x.kind === "proximo");
  const ganhar = async (centavos) => { const m = await novaMissao({ empresa, unidade, emHoras: -30, pessoas: [[a.conta, "finalizada", { horasOkEm: new Date(), valorCentavos: centavos }]] }); const p = await modelos.Participacao.findOne({ where: { missaoId: m.id } }); const g = await modelos.Ganho.create({ contaId: a.conta.id, participacaoId: p.id, missaoId: m.id, centavos, ...(await repasseNovo()) }); return (await g.reload()).repassePrevisto; };
  await trocarRegras({ REPASSE_FERIADO: "manter" }); // o teste roda no dia de hoje, e a sexta pode ser feriado
  const velho = await ganhar(8000); await trocarRegras({ REPASSE_DIA_SEMANA: 2, REPASSE_FERIADO: "manter" }); const novo = await ganhar(5000);
  assert.deepEqual([new Date(velho).getUTCDay(), new Date(novo).getUTCDay()], [5, 2]);
  const primeiro = [velho, novo].sort()[0], v = await sai(); assert.equal(v.id, `proximo-${primeiro}`); assert.match(v.text, primeiro === velho ? /R\$\s80,00/ : /R\$\s50,00/);
  assert.equal((await a.n.get("/v1/lgpd/copia")).corpo.dados.proximoRepasse.date, primeiro);
});
test("saldo baixo: um aviso por recarga, só na unidade que está acabando", async () => {
  const { empresa, unidades: [centro, sul] } = await novaEmpresa({ unidades: ["Centro", "Sul", "Nova"] });
  const lancar = (u, tipo, reais, chave) => modelos.Movimento.create({ unidadeId: u.id, tipo, centavos: reais * 100, texto: "x", chave, em: agora() });
  await lancar(centro, "recarga", 500, "a"); await lancar(sul, "recarga", 500, "b"); await repetir(avisarSaldoBaixo); assert.equal(await Evento.count(), 0);
  await lancar(centro, "missao", -350, "c"); await repetir(avisarSaldoBaixo); assert.deepEqual((await Evento.findAll()).map((e) => [e.titulo, e.unidadeId, e.permissao]), [["Saldo baixo", centro.id, "dinheiro"]]);
  adiantar(1000); await lancar(centro, "recarga", 1, "d"); await repetir(avisarSaldoBaixo); assert.equal(await Evento.count(), 2, "recarregou pouco: vale avisar de novo");
  await lancar(sul, "missao", -400, "e"); await empresa.update({ situacao: "desativada" }); await repetir(avisarSaldoBaixo); assert.equal(await Evento.count(), 2); adiantar(-1000);
});
test("regra trocada: o lembrete de presença sai na hora de cada reserva, e o saldo baixo segue a regra de agora", async () => {
  const { empresa, unidade } = await cena(); const a = await novoAutonomo(); const vagas = 1;
  const antiga = await novaMissao({ empresa, unidade, emHoras: 15, vagas, pessoas: [[a.conta, "reservada"]] }); await trocarRegras({ CONFIRMA_DE_H: 24, CONFIRMA_ATE_H: 4 });
  const nova = await novaMissao({ empresa, unidade, emHoras: 20, vagas, pessoas: [[a.conta, "reservada"]] }); const pediu = async () => (await Evento.findAll({ where: { tipo: "presenca" } })).map((e) => e.missaoId).sort();
  assert.deepEqual([(await daMissao(antiga)).regraVersao, (await daMissao(nova)).regraVersao], [1, 2]);
  await repetir(pedirPresenca); assert.deepEqual(await pediu(), [nova.id], "a de 12 h espera; a de 24 h já pede");
  const sino = async () => (await a.n.get("/v1/avisos")).corpo.itens.filter((x) => x.kind === "presenca").map((x) => x.mission); assert.deepEqual(await sino(), [nova.id], "o sino segue a mesma regra");
  adiantar(4 * H); await repetir(pedirPresenca); assert.deepEqual(await pediu(), [antiga.id, nova.id].sort()); assert.equal((await sino()).length, 2);
  await Evento.destroy({ where: {} }); adiantar(8 * H); await repetir(pedirPresenca); assert.deepEqual(await pediu(), [antiga.id, nova.id].sort(), "a antiga ainda vale a 3 h do início; a nova, a 8 h"); 
  await modelos.Movimento.create({ unidadeId: unidade.id, tipo: "recarga", centavos: 50000, texto: "x", chave: "r", em: agora() }); await repetir(avisarSaldoBaixo); assert.equal(await Evento.count({ where: { tipo: "saldoBaixo" } }), 0);
  await trocarRegras({ SALDO_BAIXO: 600 }); await repetir(avisarSaldoBaixo); assert.equal(await Evento.count({ where: { tipo: "saldoBaixo" } }), 1);
});
