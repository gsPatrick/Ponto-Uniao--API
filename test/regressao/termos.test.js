/** Termos e dúvidas: erros que já aconteceram. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { VERSAO_LEGAL } from "../../src/config/regras.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novoAutonomo, SENHA, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);

/** 25/12/2026: a versão subiu da 0.1 para a 0.2. Quem aceitou a antiga não pode ficar do lado de fora, só receber o pedido de novo aceite. */
test("quem aceitou a versão 0.1 entra normalmente e recebe o pedido de novo aceite", async () => {
  assert.notEqual(VERSAO_LEGAL, "0.1");
  const { conta } = await novoAutonomo(), { email } = conta; await conta.update({ senhaHash: await guardarSenha(SENHA) }); await M.Aceite.create({ contaId: conta.id, versao: "0.1", documentos: ["termos"] });
  const n = navegador(), entrou = await n.post("/v1/acesso/entrar", { email, senha: SENHA }); assert.equal(entrou.status, 200, JSON.stringify(entrou.corpo));
  const pede = (await n.get("/v1/termos")).corpo; assert.deepEqual([pede.falta, pede.aceite, pede.versao], [true, "0.1", VERSAO_LEGAL]); assert.ok(pede.mudancas.length);
  const aceitou = await n.post("/v1/termos/aceite", { versao: VERSAO_LEGAL }); assert.equal(aceitou.corpo.falta, false); assert.equal((await n.get("/v1/termos")).corpo.falta, false);
  assert.equal(await M.Aceite.count({ where: { contaId: conta.id } }), 2, "o aceite antigo continua guardado");
});
/** 25/12/2026: dúvidas e termos diziam que quem não confirma não sofre nada e que a empresa paga por fatura. A regra já era outra. */
test("dúvidas e termos dizem a regra que vale: não confirmar suspende e a empresa paga antes, com saldo", async () => {
  const c = (await navegador().get("/v1/config")).corpo, de = (lista, q) => lista.find((d) => d.q === q).a;
  assert.match(de(c.duvidas.trabalhar, "Preciso confirmar que vou?"), /perde o lugar e fica 24 horas sem reservar/); assert.match(de(c.duvidas.empresa, "Como eu pago?"), /antes, com saldo/);
  assert.doesNotMatch(JSON.stringify([c.duvidas, c.legal.textos]), /por fatura/); assert.match(JSON.stringify(c.legal.textos.termos), /fica 24 horas sem reservar/);
});
/** 25/12/2026: o resumo do que mudou é por público, e a taxa não pode aparecer para o autônomo. */
test("o pedido de aceite do autônomo não fala da taxa da empresa", async () => {
  const a = await novoAutonomo(), e = await novaEmpresa(), ler = async (n) => JSON.stringify((await n.get("/v1/termos")).corpo);
  assert.doesNotMatch(await ler(a.n), /10%|por cima/); assert.doesNotMatch(await ler(e.n), /10%/); assert.match(await ler(a.n), /só com o aplicativo aberto na tela/); for (const x of [a, e]) assert.doesNotMatch(await ler(x.n), /\{\w+\}/, "sem chave à mostra");
});
/** 25/12/2026: quem já tinha aceitado a versão do texto lia o resumo inteiro dele de novo, embaixo da regra trocada. */
test("o pedido de novo aceite mostra só o que mudou depois da versão aceita", async () => {
  const a = await novoAutonomo(), termos = async () => (await a.n.get("/v1/termos")).corpo, nomes = async () => (await termos()).mudancas.map(([n]) => n);
  await M.Aceite.create({ contaId: a.conta.id, versao: VERSAO_LEGAL, documentos: ["termos"] });
  await trocarRegras({ CANCELA_ATE_H: 4 }); assert.deepEqual(await nomes(), ["Cancelar sem falta, antes do início"]);
  assert.equal((await a.n.post("/v1/termos/aceite", { versao: (await termos()).versao })).status, 200);
  await trocarRegras({ RESERVA_DIAS: 7 }); assert.deepEqual(await nomes(), ["Dias à frente para reservar"], "a troca já aceita não volta");
  await trocarRegras({ RESERVA_DIAS: 5 }); assert.deepEqual(await nomes(), ["As regras voltaram ao que eram"]);
  const b = await novoAutonomo(); await M.Aceite.create({ contaId: b.conta.id, versao: "0.1", documentos: ["termos"] });
  assert.ok((await b.n.get("/v1/termos")).corpo.mudancas.some(([n]) => n === "Localização durante a missão"), "quem está no texto antigo lê o resumo do texto");
});
