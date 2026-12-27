/**
 * As contas que a tela do autônomo faz com a resposta de verdade da API: o número da tela tem que ser o número do banco.
 * O código da tela vem do site ao lado, e não de uma cópia.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fecharRepasses } from "../../src/features/ganhos/repasse-semanal.service.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { zerarSimulado } from "../../src/providers/pagamentos/index.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, somarDias, subir, trocarRegras } from "../apoio/index.js";
import { doFront } from "../apoio/front.js";

const { default: moneyOf } = await doFront("components/worker/WorkerEarnings/money.js");
const { mineOf, received, score, weekPlan } = await doFront("lib/worker.js");
const { DEFAULTS } = await doFront("services/settings.js");
before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const BASE = "/v1/autonomo/base", hoje = () => diaEm(agora());
/** O que a tela recebe: os dados da base e os ajustes dela por cima dos padrões. */
async function abrir(a) { const { settings, ...data } = (await a.n.get(BASE)).corpo; return { data, settings: { ...DEFAULTS, ...settings } }; }
const conta = async (a) => { const { data, settings } = await abrir(a); return { data, settings, money: moneyOf(data, settings, true) }; };
/** Missão feita e com as horas confirmadas: vira ganho, como em produção. */
async function feita(loja, quem, { emHoras = -30, minutos, ...extra } = {}) {
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, pessoas: [[quem.conta, "presente"]], ...extra });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, quem.conta.id), minutos ?? m.duracaoMin, { por: loja.conta.id, acao: "horas" }, t));
  return m;
}
const centavos = (v) => Math.round(v * 100);

test("o dinheiro na tela é o mesmo do resumo da API: disponível, a confirmar, retido, reservado e recebido", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()], { empresa } = loja, [unidade] = loja.unidades;
  await feita(loja, a, { emHoras: -200, minutos: 199 }); await fecharRepasses();
  await M.sequelize.query("UPDATE ganhos SET repasse_previsto = :hoje", { replacements: { hoje: hoje() } }); await fecharRepasses();
  await feita(loja, a, { emHoras: -30, minutos: 229 }); const presa = await feita(loja, a, { emHoras: -50 });
  const g = await M.Ganho.findOne({ where: { missaoId: presa.id } }); await M.Retencao.create({ ganhoId: g.id, motivo: "O check-in foi longe.", situacao: "analise", texto: "" });
  await novaMissao({ empresa, unidade, emHoras: -70, pessoas: [[a.conta, "finalizada"]] });
  await novaMissao({ empresa, unidade, emHoras: 20, pessoas: [[a.conta, "reservada"]] });
  await novaMissao({ empresa, unidade, emHoras: 0.4, pessoas: [[a.conta, "confirmada", { extraMin: 60, extraEstado: "aceita" }]] });
  const { data, money } = await conta(a), api = (await a.n.get("/v1/autonomo/ganhos")).corpo;
  assert.deepEqual([money.ready, money.waiting, money.held, money.reserved, money.advanced, money.sending].map(centavos), [api.ready, api.waiting, api.held, api.booked.total, api.advanced, api.sending.total].map(centavos));
  assert.equal(centavos(weekPlan(data).planned), centavos(api.planned));
  assert.deepEqual([money.next.date, centavos(money.next.total)], [api.next.date, centavos(api.next.total)]);
  assert.deepEqual([money.sent.length, centavos(money.sent.reduce((t, p) => t + p.total, 0))], [api.received.n, centavos(api.received.total)]);
  assert.equal(money.holds[0].value, 80); assert.equal(score(data).value, data.numeros.pontuacao.value); assert.equal(mineOf(data.missions).length, 6);
});
// Feriado fora da conta: rodando perto do Ano-Novo, um dos dois dias mudaria sozinho.
test("valores que saem em dois dias: cada um no seu dia, e o próximo Pix não soma tudo", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()], dia = new Date(`${hoje()}T12:00Z`).getUTCDay();
  await trocarRegras({ REPASSE_DIA_SEMANA: (dia + 5) % 7, REPASSE_FERIADO: "manter" }); await feita(loja, a, { emHoras: -30, minutos: 120 });
  await trocarRegras({ REPASSE_DIA_SEMANA: (dia + 2) % 7 }); await feita(loja, a, { emHoras: -50 });
  const { data, money } = await conta(a);
  assert.equal(data.next.later.length, 1);
  assert.deepEqual([money.next.date, money.next.total, money.next.later], [data.next.date, 80, [{ date: data.next.later[0].date, total: 40 }]]);
  assert.deepEqual([money.next.date, money.next.later[0].date], [somarDias(hoje(), 2), somarDias(hoje(), 5)]);
});
test("Pix antecipado: a tela sabe até quando cai, quanto custou e tira o valor do próximo", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()], [m] = [await feita(loja, a), await feita(loja, a, { emHoras: -50 })];
  const previa = (await a.n.get(`/v1/autonomo/antecipacoes/previa?missoes=${m.id}`)).corpo;
  assert.match(previa.until ?? "", /^\d{4}-\d\d-\d\dT\d\d:\d\d$/); assert.equal(previa.until, previa.ate);
  const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id], visto: { fee: previa.fee, ate: previa.ate } }); assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.deepEqual([r.corpo.until, r.corpo.pct, r.corpo.fee], [previa.until, 2, 1.6]);
  const { data, money } = await conta(a), [pix] = received(data);
  assert.deepEqual([pix.early, pix.total, pix.until, pix.fee, pix.pct], [true, 78.4, previa.until, 1.6, 2]);
  assert.deepEqual([money.ready, money.advanced, money.next.total], [80, 80, 80]);
});
test("a missão diz a versão das regras em que foi publicada: seguro e curso seguem ela, e não a de agora", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()], { empresa } = loja, [unidade] = loja.unidades;
  const antiga = await novaMissao({ empresa, unidade, emHoras: 20, pessoas: [[a.conta, "reservada"]] });
  const versao = await trocarRegras({ SEGURO_LIGADO: false }); const nova = await novaMissao({ empresa, unidade, emHoras: 30, regraVersao: versao });
  const { missions } = (await abrir(a)).data, de = (id) => missions.find((m) => m.id === id).ruleVersion;
  assert.deepEqual([de(antiga.id), de(nova.id)], [1, versao]);
  assert.equal((await a.n.get(`/v1/autonomo/missoes/${nova.id}`)).corpo.ruleVersion, versao);
});
test("as regras de uma versão antiga chegam com os nomes da tela, sem a taxa da empresa", async () => {
  const { FIRST_RULES } = await doFront("lib/rules.js"), { FIRST_ROLES } = await doFront("lib/missions.js");
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  await trocarRegras({ SEGURO_LIGADO: false, TURMA_CANCELA_ATE_H: 48, TAXA_MISSAO_PCT: 13 });
  const ler = async (n, v = "") => (await n.get(`/v1/regras${v}`)).corpo.valores, [agora_, antes, daLoja] = [await ler(a.n), await ler(a.n, "/1"), await ler(loja.n)];
  assert.deepEqual([agora_.INSURANCE, agora_.CLASS_CANCEL_UNTIL, antes.INSURANCE, antes.CLASS_CANCEL_UNTIL], [false, 48, true, 24]);
  for (const [nome, valor] of Object.entries(antes)) if (!["ROLES", "COMMUNITY"].includes(nome)) assert.deepEqual(valor, FIRST_RULES[nome], nome); // a Comunidade começa ligada só na demonstração
  assert.deepEqual(antes.ROLES.map((f) => [f.id, f.rate, !!f.training, f.seal]), FIRST_ROLES.map((f) => [f.id, f.rate, !!f.training, f.seal]));
  assert.deepEqual(["COMPANY_FEE", "FEE_FROM", "BILLING", "TOPUP_MIN"].filter((k) => k in agora_ || k in antes), []); assert.equal(daLoja.COMPANY_FEE, 13);
});
test("a tela de Regras conta o que mudou com os números de antes e de agora, e nunca a taxa da empresa", async () => {
  const { mudancasDe, NOMES } = await doFront("lib/regras-texto/mudancas.js"), a = await novoAutonomo();
  await trocarRegras({ CANCELA_ATE_H: 3, PRIMEIRA_PONTUACAO: 80, PERTO_KM: 12, ANTECIPACAO_ATE_H: 20, ANTECIPACAO_DIAS_UTEIS: 2, CARTEIRA_ANALISE_DIAS: 4, TAXA_MISSAO_PCT: 13, TOLERANCIA_MIN: 15, CURSOS_LIGADOS: true });
  const r = (await a.n.get("/v1/regras")).corpo, [v] = mudancasDe("autonomo", r.mudancas);
  assert.deepEqual(new Map(v.itens.map((i) => [i.nome, [i.antes, i.depois]])), new Map([["Cancelar sem falta, antes do início", ["2 horas", "3 horas"]], ["Pontuação de quem começa", ["70 pontos", "80 pontos"]], ["Distância do aviso de missão perto", ["30 km", "12 km"]],
    ["Hora-limite do Pix antecipado", ["22h", "20h"]], ["Prazo do Pix antecipado", ["1 dia útil", "2 dias úteis"]], ["Análise da carteira de trabalho", ["72 horas úteis", "96 horas úteis"]], ["Diferença que não muda o valor", ["10 minutos", "15 minutos"]]]));
  assert.deepEqual(Object.keys(NOMES).filter((k) => NOMES[k][0].includes("autonomo") && !(k in r.valores)), [], "toda regra que a tela conta tem o valor na resposta");
});
