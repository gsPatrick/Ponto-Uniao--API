/** 28/12/2026, pedido do cliente: sem a camiseta, a pessoa não começa a missão. Quem libera é a marca da equipe. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";
import { lembrarCamiseta } from "../../../src/features/camiseta/camiseta-avisos.service.js";
import { sequelize } from "../../../src/models/index.js";
import { montarEmail } from "../../../src/utils/email-html.js";

before(subir); after(descer); beforeEach(limpar);
const URL = "/v1/missoes", semCamiseta = () => novoAutonomo({ camisetaEm: null });
async function cena(a, campos = {}) {
  const loja = await novaEmpresa(), m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 0.1, pessoas: [[a.conta, "confirmada", campos]] });
  return { loja, m, entrar: (corpo = { code: "123456" }) => a.n.post(`${URL}/${m.id}/entrada`, corpo) };
}
const situacao = async (m) => (await M.Participacao.findOne({ where: { missaoId: m.id } })).situacao;

test("sem a camiseta não entra, nem com código, nem sem código, nem pela loja; com a marca da equipe, entra", async () => {
  const a = await semCamiseta(), { loja, m, entrar } = await cena(a), equipe = await novaEquipe();
  for (const corpo of [{ code: "123456" }, { manual: true }]) { const r = await entrar(corpo); assert.deepEqual([r.status, r.corpo.error], [422, "sem-camiseta"]); }
  const daLoja = await loja.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/entrada`, {}); assert.deepEqual([daLoja.status, daLoja.corpo.error], [422, "sem-camiseta"]);
  assert.equal(await situacao(m), "confirmada");
  const url = `/v1/equipe/contas/autonomo/${a.conta.id}/camiseta`;
  assert.equal((await a.n.post(url, { recebeu: true })).status, 401, "só a equipe marca");
  for (let i = 0; i < 2; i++) assert.equal((await equipe.n.post(url, { recebeu: true })).status, 200);
  assert.equal(await M.Auditoria.count({ where: { acao: "camiseta.recebida", alvo: a.conta.id } }), 1, "repetir não anota de novo");
  assert.equal((await entrar()).status, 200); assert.equal(await situacao(m), "presente");
});
test("o pedido marcado como entregue libera, e pedir outra camiseta depois não tranca de novo", async () => {
  const a = await semCamiseta(), { entrar } = await cena(a), equipe = await novaEquipe(), P = { tamanho: "M", modo: "retirada" };
  await trocarRegras({ CAMISETA_VALOR: 0 }); await a.n.post("/v1/autonomo/camiseta", P);
  const { id } = (await equipe.n.get("/v1/equipe/camisetas")).corpo.itens[0];
  for (const estado of ["separada", "pronta"]) { await equipe.n.patch(`/v1/equipe/camisetas/${id}`, { estado }); assert.equal((await entrar()).corpo.error, "sem-camiseta", estado); }
  await equipe.n.patch(`/v1/equipe/camisetas/${id}`, { estado: "entregue" });
  assert.equal((await a.n.post("/v1/autonomo/camiseta", P)).status, 201);
  assert.equal((await entrar()).status, 200);
});
test("marcada por engano: a equipe desmarca, e a entrada fecha", async () => {
  const a = await novoAutonomo(), { entrar } = await cena(a), equipe = await novaEquipe();
  assert.equal((await equipe.n.post(`/v1/equipe/contas/autonomo/${a.conta.id}/camiseta`, { recebeu: false })).corpo.camisetaEm, null);
  assert.equal((await entrar()).corpo.error, "sem-camiseta");
  assert.equal((await equipe.n.get(`/v1/equipe/contas/autonomo/${a.conta.id}`)).corpo.camisetaEm, null);
});
test("a pessoa vê a regra na reserva e se já recebeu", async () => {
  const a = await semCamiseta(), { m } = await cena(a), base = (await a.n.get("/v1/autonomo/base")).corpo;
  assert.equal(base.settings.camisetaEm, "");
  assert.equal(base.missions.find((x) => x.id === m.id).people.find((p) => p.id === "voce").rules.SHIRT_REQUIRED, true);
});
test("quem já trabalhou informa as horas do mesmo jeito", async () => {
  const a = await semCamiseta(), loja = await novaEmpresa(), m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -6, pessoas: [[a.conta, "confirmada"]] });
  const r = await a.n.post(`${URL}/${m.id}/horarios`, { from: "08:00", to: "12:00", reason: "esqueci", text: "" }); assert.notEqual(r.corpo.error, "sem-camiseta");
});
test("vale a regra do dia da reserva; com a parte Camiseta desligada, ninguém é barrado", async () => {
  const a = await semCamiseta(), antes = await cena(a);
  const solta = await trocarRegras({ CAMISETA_OBRIGATORIA: false }), b = await semCamiseta(), livre = await cena(b, { regraVersao: solta });
  assert.equal((await antes.entrar()).corpo.error, "sem-camiseta"); assert.equal((await livre.entrar()).status, 200);
  const semParte = await trocarRegras({ CAMISETA_OBRIGATORIA: true, CAMISETA_LIGADA: false }), c = await semCamiseta();
  assert.equal((await (await cena(c, { regraVersao: semParte })).entrar()).status, 200);
});
const avisos = async (a) => (await M.Evento.findAll({ where: { contaId: a.conta.id }, order: [["em", "ASC"]] })).filter((e) => e.modelo?.startsWith("camiseta-"));
test("reservou sem pedir a camiseta: um aviso por dia, que abre a página dela; quem pediu ou já recebeu não ouve nada", async () => {
  await trocarRegras({ CAMISETA_NA_RESERVA: false, CAMISETA_VALOR: 0 });
  const loja = await novaEmpresa(), nova = (emHoras) => novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, vagas: 5 }), um = await nova(60), outra = await nova(80);
  const a = await semCamiseta(), pediu = await semCamiseta(), tem = await novoAutonomo();
  assert.equal((await pediu.n.post("/v1/autonomo/camiseta", { tamanho: "M", modo: "retirada" })).status, 201);
  for (const x of [a, pediu, tem]) assert.equal((await x.n.post(`${URL}/${um.id}/reserva`, {})).status, 201);
  assert.equal((await a.n.post(`${URL}/${outra.id}/reserva`, {})).status, 201);
  assert.deepEqual((await avisos(a)).map((e) => e.modelo), ["camiseta-pedir"]); assert.deepEqual([(await avisos(pediu)).length, (await avisos(tem)).length], [0, 0]);
  const noSino = (await a.n.get("/v1/autonomo/base")).corpo.events.find((e) => e.kind === "camiseta"); assert.equal(noSino.href, "/autonomo/camiseta");
});
test("perto da missão e ainda sem a camiseta: um lembrete só, com ou sem pedido; some quando a regra não pede", async () => {
  const ha = new Date(Date.now() - 5 * 864e5), a = await semCamiseta(), tem = await novoAutonomo(), loja = await novaEmpresa(), livre = await semCamiseta();
  const solta = await trocarRegras({ CAMISETA_OBRIGATORIA: false }); await trocarRegras({ CAMISETA_OBRIGATORIA: true });
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 40, pessoas: [[a.conta, "reservada"], [tem.conta, "reservada"], [livre.conta, "reservada", { regraVersao: solta }]] });
  const longe = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 90, pessoas: [[a.conta, "reservada"]] });
  await lembrarCamiseta(); assert.equal((await avisos(a)).length, 0, "acabou de reservar");
  await sequelize.query("UPDATE participacoes SET criado_em = :ha", { replacements: { ha } });
  for (let i = 0; i < 2; i++) await lembrarCamiseta();
  assert.deepEqual((await avisos(a)).map((e) => [e.modelo, e.chave.split(":")[0]]), [["camiseta-lembrete", "camiseta-lembrete"]]); assert.equal((await avisos(tem)).length + (await avisos(livre)).length, 0);
  assert.ok(m.id !== longe.id);
});
test("a equipe marcou na ficha: a pessoa é avisada uma vez", async () => {
  const a = await semCamiseta(), equipe = await novaEquipe();
  for (let i = 0; i < 2; i++) await equipe.n.post(`/v1/equipe/contas/autonomo/${a.conta.id}/camiseta`, { recebeu: true });
  assert.deepEqual((await avisos(a)).map((e) => [e.modelo, e.titulo]), [["camiseta-entregue", "Camiseta entregue"]]);
});
test("o e-mail de cadastro aprovado fala da camiseta só quando ela é pedida", () => {
  assert.match(montarEmail("cadastro-aprovado", { area: "autonomo", nome: "Ana", camiseta: true }).texto, /- Peça a sua camiseta/);
  for (const dados of [{ area: "autonomo", nome: "Ana" }, { area: "empresa", nome: "Ana" }]) assert.doesNotMatch(montarEmail("cadastro-aprovado", dados).texto, /camiseta/i);
});
