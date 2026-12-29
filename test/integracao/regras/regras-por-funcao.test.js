/** Cada função pode ter a sua regra. A exceção vence a geral, a geral alcança quem não tem, e o que já nasceu termina na versão dele. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regrasAgora, regrasDe } from "../../../src/features/regras/regras.service.js";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { acertar, adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa as criarEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", H = 36e5;
const daqui = (n) => somarDias(diaEm(agora()), n);
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [daqui(3)], start: 8, hours: 4, seats: 2, ...extra });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error, campo) => assert.deepEqual([r.status, r.corpo.error, r.corpo.campo], [status, error, campo], JSON.stringify(r.corpo));
async function loja() {
  const e = await criarEmpresa({ modo: "saldo" }), [u] = e.unidades;
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e8, texto: "Pix", chave: randomUUID() }, t));
  return { ...e, u };
}
const funcao = async (id, mudar) => trocarRegras({ FUNCOES: (await regrasAgora()).valores.FUNCOES.map((f) => (f.id === id ? { ...f, ...mudar } : f)) });
const excecao = (id, regras) => funcao(id, { regras });

test("publicar: cada limite da função vence o geral, e as outras funções continuam na geral", async () => {
  const e = await loja();
  await excecao("caixa", { HORAS_MIN: 3, HORAS_MAX: 10, VAGAS_MAX: 2, ADICIONAIS: [0, 15], NOTAS_MINIMAS: [0, 3], MESES_A_FRENTE: 3, TAXA_MISSAO_PCT: 5, RESERVA_DIAS: 9, VALOR_HORA_TIPO: "sugerido", VALOR_HORA_PISO: 12, VALOR_HORA_TETO: 40 });
  const sim = [{ hours: 10 }, { hours: 3 }, { bonus: 15 }, { needs: { rating: 3 } }, { rate: 12 }, { rate: 40 }], nao = [[{ hours: 2.5 }, "hours"], [{ hours: 10.5 }, "hours"], [{ seats: 3 }, "seats"], [{ bonus: 20 }, "bonus"], [{ needs: { rating: 4 } }, "needs"]];
  for (const x of sim) ok(await e.n.post(`${BASE}/previa`, pedido(e.u, x)));
  for (const [x, campo] of nao) { nega(await e.n.post(`${BASE}/previa`, pedido(e.u, x)), 400, "dado-invalido", campo); nega(await e.n.post(BASE, pedido(e.u, x)), 400, "dado-invalido", campo); nega(await e.n.post("/v1/empresa/modelos", { ...pedido(e.u, x), ...x.needs, needs: undefined }), 400, "dado-invalido", campo === "needs" ? "rating" : campo); }
  for (const rate of [11.99, 40.01]) nega(await e.n.post(BASE, pedido(e.u, { rate })), 422, "valor-da-hora", "rate");
  const p = ok(await e.n.post(`${BASE}/previa`, pedido(e.u, { rate: 30 }))); assert.deepEqual([p.taxa, p.fee, p.bookAhead], [5, 12, 9]);
  const outra = (x) => pedido(e.u, { roleId: "limpeza", ...x });
  ok(await e.n.post(`${BASE}/previa`, outra({ hours: 1, seats: 20, bonus: 50, needs: { rating: 4.5 } }))); nega(await e.n.post(`${BASE}/previa`, outra({ hours: 8.5 })), 400, "dado-invalido", "hours");
  assert.deepEqual((({ taxa, bookAhead, rate }) => [taxa, bookAhead, rate])(ok(await e.n.post(`${BASE}/previa`, outra({ rate: 99 })))), [10, 5, 17]);
});
test("mudar a geral alcança quem não tem exceção e não toca em quem tem; voltar ao geral limpa", async () => {
  await excecao("caixa", { HORAS_MAX: 10 }); await trocarRegras({ HORAS_MAX: 6 });
  let { valores, versao } = await regrasAgora(); assert.deepEqual([regrasDe(versao, "caixa").HORAS_MAX, regrasDe(versao, "limpeza").HORAS_MAX], [10, 6]);
  await funcao("caixa", { regras: undefined }); ({ valores, versao } = await regrasAgora());
  assert.deepEqual([regrasDe(versao, "caixa").HORAS_MAX, valores.HORAS_MAX, regrasDe(versao - 1, "caixa").HORAS_MAX], [6, 6, 10]);
});
test("missão e reserva terminam na exceção em que nasceram", async () => {
  const e = await loja(), a = await novoAutonomo(), b = await novoAutonomo();
  await excecao("caixa", { VAGAS_MAX: 3, EXTRA_MAX_H: 5, TAXA_MISSAO_PCT: 5, CANCELA_ATE_H: 1, CONFIRMA_DE_H: 24, CONFIRMA_ATE_H: 1, SUSPENSAO_DIAS: [2] });
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(e.u)), 201); ok(await a.n.post(`/v1/missoes/${id}/reserva`), 201);
  await excecao("caixa", { VAGAS_MAX: 1 });
  const m = ok(await e.n.get(`${BASE}/${id}`)); assert.deepEqual([m.taxa, m.rules.EXTRA_MAX, m.rules.SEATS_MAX], [5, 5, 3]);
  ok(await e.n.patch(`${BASE}/${id}`, { seats: 3 })); nega(await e.n.patch(`${BASE}/${id}`, { seats: 4 }), 422, "vagas", "seats");
  const minha = ok(await a.n.get(`/v1/autonomo/missoes/${id}`)).people.find((p) => p.id === "voce").rules; assert.deepEqual([minha.CANCEL_UNTIL, minha.CONFIRM_FROM, minha.PAUSE_DAYS], [1, 24, [2]]);
  const nova = ok(await b.n.get(`/v1/autonomo/missoes/${id}`)).bookRules; assert.deepEqual([nova.CANCEL_UNTIL, nova.CONFIRM_FROM, nova.PAUSE_DAYS], [2, 12, [1, 3, 7]]);
});
test("o banco e o código leem a mesma exceção: janela, tolerância, falta e prazo para desfazer", async () => {
  const e = await loja(), a = await novoAutonomo();
  await excecao("caixa", { RESERVA_DIAS: 2, TOLERANCIA_MIN: 60, SUSPENSAO_DIAS: [4], FALTA_DESFAZER_H: 5 });
  ok(await e.n.post(BASE, pedido(e.u)), 201); const { ids: [limpeza] } = ok(await e.n.post(BASE, pedido(e.u, { roleId: "limpeza" })), 201);
  assert.deepEqual(ok(await a.n.get("/v1/autonomo/missoes")).itens.map((m) => m.id), [limpeza]);
  const m = await novaMissao({ empresa: e.empresa, unidade: e.u, emHoras: -1, pessoas: [[a.conta, "confirmada"]] });
  assert.equal(m.funcao, "caixa"); ok(await e.n.post(`${BASE}/${m.id}/pessoas/${a.conta.id}/falta`));
  const s = await M.Suspensao.findOne({ where: { contaId: a.conta.id } }); assert.equal(Math.round((s.fimEm - s.inicioEm) / H), 96);
  assert.deepEqual(ok(await a.n.get("/v1/autonomo/base")).pause.rules.PAUSE_DAYS, [4]);
  adiantar(6 * H); try { nega(await e.n.delete(`${BASE}/${m.id}/pessoas/${a.conta.id}/falta`), 422, "prazo-desfazer"); } finally { acertar(); }
});
test("seguidas: vale o limite da função que a pessoa está reservando", async () => {
  const e = await loja(), a = await novoAutonomo(); await trocarRegras({ SEGUIDAS_MAX: 1 }); await excecao("limpeza", { SEGUIDAS_MAX: 0 });
  const ids = []; for (const [i, roleId] of ["limpeza", "caixa", "limpeza"].entries()) ids.push(ok(await e.n.post(BASE, pedido(e.u, { roleId, days: [daqui(i + 1)] })), 201).ids[0]);
  ok(await a.n.post(`/v1/missoes/${ids[0]}/reserva`), 201); nega(await a.n.post(`/v1/missoes/${ids[1]}/reserva`), 422, "seguidas"); ok(await a.n.post(`/v1/missoes/${ids[2]}/reserva`), 201);
});
test("a exceção da taxa chega à empresa e nunca ao autônomo, nem a quem não entrou", async () => {
  const e = await loja(), a = await novoAutonomo(), dono = await novaEquipe();
  const v = await excecao("caixa", { TAXA_MISSAO_PCT: 7.25, HORAS_MAX: 10, EXTRA_MAX_H: 3 });
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(e.u)), 201);
  const daEmpresa = ok(await e.n.get("/v1/regras")).funcoes; assert.deepEqual(daEmpresa.map((f) => [f.funcao, f.regras.map((r) => [r.regra, r.valor, r.geral])]), [["caixa", [["TAXA_MISSAO_PCT", 7.25, 10], ["HORAS_MAX", 10, 8], ["EXTRA_MAX_H", 3, 2]]]]);
  assert.deepEqual(ok(await a.n.get("/v1/regras")).funcoes[0].regras.map((r) => r.regra), ["EXTRA_MAX_H"]);
  const publico = ok(await navegador().get("/v1/config")); assert.deepEqual(publico.funcoes.find((f) => f.id === "caixa").rules, { HOURS_MAX: 10, EXTRA_MAX: 3 });
  for (const rota of ["/v1/config", "/v1/regras", `/v1/regras/${v}`, "/v1/autonomo/base", "/v1/autonomo/missoes", `/v1/autonomo/missoes/${id}`]) assert.doesNotMatch(JSON.stringify(ok(await a.n.get(rota))), /7\.25|7,25|TAXA_MISSAO|COMPANY_FEE/, rota);
  const painel = ok(await dono.n.get("/v1/equipe/regras")).porFuncao.find((f) => f.funcao === "caixa").regras;
  assert.deepEqual([painel.HORAS_MAX, painel.HORAS_MIN], [{ valor: 10, de: "funcao", geral: 8 }, { valor: 1, de: "geral", geral: 1 }]);
});
test("função nova criada pela equipe aparece em publicar, na busca, na planilha e no perfil", async () => {
  const e = await loja(), a = await novoAutonomo(), { valores } = await regrasAgora();
  await trocarRegras({ FUNCOES: [{ id: "peixaria", nome: "Peixaria", centavos: 2300, nota: 4, texto: "Atender no balcão." }, ...valores.FUNCOES] });
  const { ids: [id] } = ok(await e.n.post(BASE, pedido(e.u, { roleId: "peixaria" })), 201);
  assert.deepEqual((({ rate, needs }) => [rate, needs.rating])(ok(await e.n.get(`${BASE}/${id}`))), [23, 4]);
  for (const filtro of ["funcoes=peixaria", "busca=peixar"]) assert.deepEqual(ok(await a.n.get(`/v1/autonomo/missoes?${filtro}`)).itens.map((m) => m.id), [id], filtro);
  nega(await a.n.post(`/v1/missoes/${id}/reserva`), 422, "requisitos");
  const [primeira] = ok(await navegador().get("/v1/config")).funcoes; assert.deepEqual([primeira.name, primeira.text, primeira.rating], ["Peixaria", "Atender no balcão.", 4]);
  assert.ok(ok(await a.n.get("/v1/autonomo/perfil-publico")).funcoes.some((f) => f.id === "peixaria"));
});
