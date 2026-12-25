/**
 * O que as telas leem ao abrir e o que a API responde, comparados campo a campo.
 * O lado da tela são os dados de exemplo do próprio site: campo novo lá falha aqui até a API responder.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { PADROES } from "../../src/features/avisos/avisos.constants.js";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, novoGestor, subir } from "../apoio/index.js";
import { doFront } from "../apoio/front.js";

const { getSnapshot, ME, startFew } = await doFront("services/missions.js");
const { DEFAULTS, companyStore } = await doFront("services/settings.js");
before(subir); after(descer); beforeEach(limpar);

/** null e undefined não dizem o tipo: o outro lado manda. */
const tipo = (v) => (Array.isArray(v) ? "lista" : v === null || v === undefined ? "" : typeof v);
function diferencas(tela, api, fora = {}) {
  return Object.entries(tela).filter(([k]) => !(k in fora)).flatMap(([k, v]) => {
    if (!(k in api)) return [`falta ${k}`];
    const [a, b] = [tipo(v), tipo(api[k])];
    return a && b && a !== b ? [`${k}: a tela espera ${a}, a API manda ${b}`] : [];
  });
}
/** A tela não espera estes da API na base. Pôr um campo aqui precisa do porquê e de quando a exceção sai: são o que falta para integrar. */
const FORA = { fotoBase: "a API guarda a foto inteira. Sai quando o front mandar a foto para a API", impedida: "caso de Simular. Sai quando a exclusão ler as pendências da API", appMinimo: "vem de GET /config. Sai quando o front ler /config", turmas: "vem de GET /cursos, com os lugares de agora. Sai quando o front ler as turmas da API", turmasCaso: "caso de Simular. Sai junto com turmas", bloqueadoEm: "só na demonstração: com a API, o texto do dia vem pronto em contaBloqueio", bloqueioGuardado: "só na demonstração: o servidor guarda o bloqueio e o devolve ao reativar" };
const NO_APARELHO = ["vibrar", "numero", "pushDepois"];
/** A API só guarda o que a pessoa mexeu, e a tela completa com o padrão. Então: salva cada ajuste da tela e lê de volta. */
async function ajustesIguais(n, area, tela) {
  const base = async () => (await n.get(`/v1/${area}/base`)).corpo.settings;
  const antes = await base(), ajustes = Object.fromEntries(Object.entries(tela).filter(([k]) => !(k in antes) && !(k in FORA)));
  const recusados = [];
  for (const [k, v] of Object.entries(ajustes)) { const r = await n.patch("/v1/conta/preferencias", { [k]: v }); if (r.status !== 200) recusados.push(k); }
  const depois = await base();
  return { recusados, diferentes: Object.keys(ajustes).filter((k) => !recusados.includes(k) && !NO_APARELHO.includes(k) && JSON.stringify(depois[k]) !== JSON.stringify(ajustes[k])), formato: diferencas(tela, antes, { ...FORA, ...ajustes }) };
}
const CERTO = { recusados: [], diferentes: [], formato: [] };

test("autônomo: todo ajuste da tela é guardado e volta igual, e o resto vem na base com o mesmo tipo", async () => {
  assert.deepEqual(await ajustesIguais((await novoAutonomo()).n, "autonomo", DEFAULTS), CERTO);
});
test("empresa: todo ajuste da tela é guardado e volta igual, e o resto vem na base com o mesmo tipo", async () => {
  const { n } = await novaEmpresa(), tela = companyStore.get();
  assert.deepEqual(await ajustesIguais(n, "empresa", tela), CERTO);
  const { corpo } = await n.get("/v1/empresa/base");
  assert.deepEqual(diferencas(tela.unidades[0], corpo.settings.unidades[0]), []); assert.deepEqual(diferencas(tela.gestores[0], corpo.settings.gestores[0]), []);
});
/** Estado do servidor: a tela só lê. Quem gravasse `trocados` ou `documentos` diria sozinho que o documento vale; `verificacao` destravaria a reserva e a publicação; `biometria`, `outroAparelho` e `duasEtapas` esconderiam um aparelho ou desligariam a proteção sem senha. */
const SO_LEITURA = { biometria: true, outroAparelho: false, duasEtapas: false, documentos: { rg: "ok" }, trocados: {}, recusados: {}, docPedido: null, verificacao: false };
test("o que é estado do servidor vem na base e não pode ser gravado como preferência", async () => {
  for (const [area, { n }] of [["autonomo", await novoAutonomo()], ["empresa", await novaEmpresa()]]) {
    const { settings } = (await n.get(`/v1/${area}/base`)).corpo;
    for (const [k, v] of Object.entries(SO_LEITURA)) { assert.ok(k in settings, `${area}: falta ${k}`); assert.equal((await n.patch("/v1/conta/preferencias", { [k]: v })).status, 400, `${area}: ${k}`); }
  }
});
/** 25/12/2026: a tela passou a ler `enviados`, e a base não mandava. */
test("empresa: a base diz quais documentos já chegaram, e a tela não grava isso", async () => {
  const { n } = await novaEmpresa(), { settings } = (await n.get("/v1/empresa/base")).corpo;
  assert.deepEqual(settings.enviados, Object.entries(settings.documentos).filter(([, estado]) => estado !== "falta").map(([id]) => id));
  assert.equal((await n.patch("/v1/conta/preferencias", { enviados: ["contrato-social"] })).status, 400);
});
test("o padrão dos avisos é o mesmo na tela e na API: quem nunca mexeu recebe o que a tela mostra ligado", () => {
  const tela = { ...companyStore.defaults, ...DEFAULTS };
  assert.deepEqual(Object.entries(PADROES).filter(([k, v]) => tela[k] !== v), []);
});
test("missão: autônomo e empresa recebem os campos que os cartões e o detalhe leem", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(), [u] = loja.unidades;
  await novaMissao({ empresa: loja.empresa, unidade: u, taxaPct: 10, pessoas: [[a.conta, "reservada"]] });
  startFew("Ana");
  const { missions } = getSnapshot(), exemplo = missions.find((m) => m.people.some((p) => p.id === ME)), daLoja = missions.find((m) => m.company === "modelo" && m.people.length);
  const [dele] = (await a.n.get("/v1/autonomo/base")).corpo.missions, [dela] = (await loja.n.get("/v1/empresa/base")).corpo.missions;
  const DA_LOJA = ["code", "taxa", "prepaid", "settled", "by", "at", "batch"];
  assert.deepEqual(diferencas(exemplo, dele, Object.fromEntries(DA_LOJA.map((k) => [k, "é da loja"]))), []);
  for (const k of ["code", "taxa", "prepaid", "settled", "by"]) assert(!(k in dele), `${k} é só da loja`);
  assert.deepEqual(diferencas(daLoja, dela, { km: "a loja não vê distância" }), []);
  assert.deepEqual(diferencas(exemplo.people.find((p) => p.id === ME), dele.people.find((p) => p.id === ME)), []); assert.deepEqual(diferencas(daLoja.people[0], dela.people[0]), []);
});
test("dinheiro: próximo Pix, Pix pagos, saldo e faturas com o formato das telas", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(), [u] = loja.unidades;
  await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2026-11", vencimento: "2026-12-28", fechadaEm: agora(), totalCentavos: 8800, taxaCentavos: 800, situacao: "aberta" });
  await M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos: 10000, por: "Ana", texto: "Pix", chave: "c1", em: agora() });
  const { next, paid, holds, events, day, worker, company } = getSnapshot(), dele = (await a.n.get("/v1/autonomo/base")).corpo, dela = (await loja.n.get("/v1/empresa/base")).corpo;
  assert.deepEqual(diferencas({ next, paid, holds, events, day, worker }, dele), []);
  assert.deepEqual(diferencas(next, dele.next), []); assert.deepEqual(diferencas(worker, dele.worker), []);
  assert.deepEqual(diferencas(company, dela.company, { moves: "a lista vem de GET /empresa/saldo" }), []);
  assert.deepEqual(diferencas(company.invoices.find((f) => f.status !== "Paga"), dela.company.invoices[0], { items: "vem de GET /empresa/faturas/:id" }), []);
  const { corpo } = await loja.n.get("/v1/empresa/saldo"); assert.deepEqual(diferencas(company.moves.find((m) => m.kind === "recarga"), (corpo.itens ?? corpo.moves)[0]), []);
});
test("quem cuida de uma unidade abre a tela com o mesmo formato de quem cuida de tudo, menos a cobrança que não é dele", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila"] }), quem = async (papel) => (await (await novoGestor(loja.empresa, papel, loja.unidades[1].id)).n.get("/v1/empresa/base")).corpo;
  const tudo = (await loja.n.get("/v1/empresa/base")).corpo;
  for (const [papel, faltam] of [["gerente", ["emailFatura", "limite", "pagamento", "pedido", "separar"]], ["financeiro", ["limite"]]]) { const parte = await quem(papel); assert.deepEqual(Object.keys(tudo.settings).filter((k) => !(k in parte.settings)).sort(), faltam, papel); assert.deepEqual(Object.keys(tudo).filter((k) => !(k in parte)), []); }
});
