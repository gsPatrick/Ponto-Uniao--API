/** Cada função com a sua regra: mora em FUNCOES[].regras, na mesma versão e no mesmo histórico. Ausente, vale a geral. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { POR_FUNCAO } from "../../../src/config/regras-versoes.js";
import { regrasAgora } from "../../../src/features/regras/regras.service.js";
import { descer, limpar, navegador, novaEquipe, subir } from "../../apoio/index.js";

const REGRAS = "/v1/equipe/regras", CONTEUDOS = "/v1/equipe/conteudos";
before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const funcoes = async () => (await regrasAgora()).valores.FUNCOES;
const com = async (id, regras) => (await funcoes()).map((f) => (f.id === id ? { ...f, regras } : f));
const publicar = async (n, valores) => n.post(REGRAS, { base: (await regrasAgora()).versao, valores, motivo: "teste" });
const caixa = async () => (await funcoes()).find((f) => f.id === "caixa");

test("exceção por função: grava, entra no histórico, volta à geral e não sai para o público", async () => {
  const { n } = await novaEquipe();
  ok(await publicar(n, { FUNCOES: await com("caixa", { HORAS_MAX: 12, TAXA_MISSAO_PCT: 13.37 }) }), 201);
  assert.deepEqual((await caixa()).regras, { HORAS_MAX: 12, TAXA_MISSAO_PCT: 13.37 });
  const { itens: [u] } = ok(await n.get(`${REGRAS}/historico?regra=FUNCOES`));
  assert.deepEqual([u.mudancas[0].item, u.mudancas[0].antes.regras, u.mudancas[0].depois.regras.HORAS_MAX], ["caixa", undefined, 12]);
  assert.doesNotMatch(JSON.stringify(ok(await navegador().get("/v1/config"))), /13[.,]37/);
  ok(await publicar(n, { FUNCOES: await com("caixa", {}) }), 201);
  assert.ok(!("regras" in (await caixa())), "vazio é gravado sem a chave");
});
test("exceção por função: mesmos limites da geral, só nas regras que aceitam, e a geral não quebra uma exceção", async () => {
  const { n } = await novaEquipe(), nega = (r) => { assert.equal(r.status, 400, JSON.stringify(r.corpo)); return r.corpo; };
  for (const ruim of [{ HORAS_MAX: 25 }, { PERTO_KM: 2 }, { HORAS_MAX: null }, { INVENTADA: 1 }, { ADICIONAIS: [10] }]) nega(await publicar(n, { FUNCOES: await com("caixa", ruim) }));
  const erro = nega(await publicar(n, { FUNCOES: await com("caixa", { HORAS_MIN: 9 }) }));
  assert.equal(erro.campo, "FUNCOES.caixa.HORAS_MIN"); assert.match(erro.message, /^Operador de caixa: /);
  ok(await publicar(n, { FUNCOES: await com("caixa", { HORAS_MIN: 6, ADICIONAIS: [0, 10] }) }), 201);
  assert.equal(nega(await publicar(n, { HORAS_MAX: 5 })).campo, "FUNCOES.caixa.HORAS_MIN");
  // Valor da hora: a tabela do caixa é R$ 20.
  for (const ruim of [{ VALOR_HORA_PISO: 30, VALOR_HORA_TETO: 25 }, { VALOR_HORA_TIPO: "minimo", VALOR_HORA_TETO: 19 }, { VALOR_HORA_TIPO: "sugerido", VALOR_HORA_PISO: 21 }]) assert.match(nega(await publicar(n, { FUNCOES: await com("caixa", ruim) })).campo, /^FUNCOES\.caixa\.VALOR_HORA_/);
  ok(await publicar(n, { FUNCOES: await com("caixa", { VALOR_HORA_TIPO: "sugerido", VALOR_HORA_PISO: 17, VALOR_HORA_TETO: 25 }) }), 201);
});
test("exceção por função: a prévia diz quais funções mudam, e os campos se descrevem", async () => {
  const { n } = await novaEquipe(), previa = async (valores) => ok(await n.post(`${REGRAS}/previa`, { valores }));
  ok(await publicar(n, { FUNCOES: await com("caixa", { HORAS_MAX: 6 }) }), 201);
  assert.deepEqual((await previa({ HORAS_MAX: 10 })).mudancas[0].funcoes, (await funcoes()).map((f) => f.id).filter((id) => id !== "caixa"), "a exceção não segue a geral");
  const uma = await previa({ FUNCOES: await com("caixa", { HORAS_MAX: 12 }) });
  assert.deepEqual([uma.mudancas[0].funcoes, uma.avisos.length], [["caixa"], 1]);
  assert.equal((await previa({ PERTO_KM: 5 })).mudancas[0].funcoes, null);
  const { porFuncao } = ok(await n.get(`${CONTEUDOS}/campos`));
  assert.deepEqual(porFuncao.filter((c) => c.excecao).map((c) => c.campo), POR_FUNCAO.map((r) => `regras.${r}`));
  assert.deepEqual((({ min, max, geral }) => [min, max, geral])(porFuncao.find((c) => c.campo === "regras.HORAS_MAX")), [1, 24, 8]);
  assert.deepEqual(ok(await n.get(REGRAS)).regras.filter((r) => r.porFuncao).map((r) => r.regra).sort(), [...POR_FUNCAO].sort());
});
test("funções: só a ordem mudou, e isso é uma versão com nome no histórico", async () => {
  const { n } = await novaEquipe(), antes = await funcoes();
  ok(await publicar(n, { FUNCOES: [...antes].reverse() }), 201);
  const { itens: [u] } = ok(await n.get(`${REGRAS}/historico?regra=FUNCOES`));
  assert.deepEqual([u.mudancas.length, u.mudancas[0].item, u.mudancas[0].nome], [1, "(ordem)", "Funções e valor da hora: ordem da lista"]);
  assert.deepEqual(u.mudancas[0].depois, antes.map((f) => f.id).reverse());
  assert.equal((await publicar(n, { FUNCOES: await funcoes() })).status, 422, "igual não é mudança");
});
