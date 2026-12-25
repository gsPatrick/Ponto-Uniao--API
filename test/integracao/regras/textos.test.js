/** Regra trocada no painel chega às dúvidas, aos termos e às regras de cada público. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { VERSAO } from "../../../src/config/regras-texto/textos/meta.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novoAutonomo, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const config = async () => (await navegador().get("/v1/config")).corpo;

test("trocar regra citada muda o texto, sobe a versão dos termos e pede novo aceite dizendo antes e agora", async () => {
  const a = await novoAutonomo(); await M.Aceite.create({ contaId: a.conta.id, versao: VERSAO, documentos: ["termos"] });
  assert.equal((await a.n.get("/v1/termos")).corpo.falta, false);
  const v = await trocarRegras({ CONFIRMA_DE_H: 10, SEGUIDAS_MAX: 0, REPASSE_DIA_SEMANA: 3 });
  const c = await config(), textos = JSON.stringify([c.duvidas, c.legal.textos]);
  assert.match(textos, /entre 10 e 2 horas/); assert.match(textos, /toda quarta/); assert.doesNotMatch(textos, /seguidas|sexta|\{[a-z_]+\}/);
  const t = (await a.n.get("/v1/termos")).corpo; assert.deepEqual([t.versao, t.falta], [`${VERSAO}.${v}`, true]);
  assert.ok(t.mudancas.some(([nome, x]) => nome === "Confirmação abre antes do início" && x === "Antes: 12 horas. Agora: 10 horas."), JSON.stringify(t.mudancas));
  assert.equal((await a.n.post("/v1/termos/aceite", { versao: t.versao })).corpo.falta, false);
});
test("trocar a taxa não muda nenhum texto público e não pede novo aceite a ninguém", async () => {
  const antes = await config(); await trocarRegras({ TAXA_MISSAO_PCT: 13 }); const c = await config();
  assert.equal(c.legal.versao, VERSAO); assert.deepEqual([c.duvidas, c.legal], [antes.duvidas, antes.legal]); assert.match(JSON.stringify(c.duvidas.empresa), /Você vê a taxa antes de publicar/);
});
test("texto publicado pela equipe aceita as {chaves}, conta as trocas só dali em diante e o painel continua mostrando as chaves", async () => {
  await trocarRegras({ CONFIRMA_DE_H: 10 }); const { n } = await novaEquipe();
  const atual = (await n.get("/v1/equipe/conteudos")).corpo.itens.find((i) => i.chave === "legal").valor; assert.match(JSON.stringify(atual), /\{confirmar_entre\}/);
  const valor = JSON.parse(JSON.stringify({ ...atual, versao: "1.0" }).replace(/\[\[([^"[\]]+)\]\]/g, "$1")); const r = await trocarConteudo(n, "legal", valor); assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 300));
  assert.equal((await config()).legal.versao, "1.0"); const v = await trocarRegras({ CANCELA_ATE_H: 4 }); const c = await config();
  assert.equal(c.legal.versao, `1.0.${v}`); assert.match(JSON.stringify(c.legal.textos), /até 4 horas antes do início/); assert.deepEqual(c.legal.mudancas.autonomo[0], ["Cancelar sem falta, antes do início", "Antes: 2 horas. Agora: 4 horas."]);
  assert.doesNotMatch(JSON.stringify(c.legal.mudancas), /Confirmação abre antes do início/);
});
test("GET /v1/regras: o autônomo não recebe a taxa, nem no histórico nem em versão antiga; a empresa recebe", async () => {
  await trocarRegras({ TAXA_MISSAO_PCT: 13 }); await trocarRegras({ TAXA_MISSAO_PCT: 14, RESERVA_DIAS: 7 });
  const a = await novoAutonomo(), e = await novaEmpresa(); assert.equal((await navegador().get("/v1/regras")).status, 401);
  for (const rota of ["/v1/regras", "/v1/regras/1", "/v1/regras/2"]) { const r = await a.n.get(rota); assert.equal(r.status, 200); assert.doesNotMatch(JSON.stringify(r.corpo), /TAXA_MISSAO|Taxa da empresa|\b1[034]\s?%/, rota); }
  const [doA, doE] = [(await a.n.get("/v1/regras")).corpo, (await e.n.get("/v1/regras")).corpo];
  assert.deepEqual(doA.mudancas.map((m) => m.mudancas.map((x) => [x.regra, x.antes, x.depois])), [[["RESERVA_DIAS", 5, 7]]]); assert.ok(doA.atualizadaEm);
  assert.equal(doE.regras.find((r) => r.regra === "TAXA_MISSAO_PCT").valor, 14); assert.equal(doE.mudancas.length, 2);
});
