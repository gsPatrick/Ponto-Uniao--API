/** 27/12/2026: quem pedia a recarga antes de a equipe cadastrar a chave Pix nunca via para onde pagar, nem pedindo de novo. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { publicarRegras } from "../../../src/features/regras/regras.service.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { zerarSimulado } from "../../../src/providers/pagamentos/index.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, SENHA, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const R = "/v1/empresa/saldo/recargas", A = { chave: "recebe@exemplo.com", titular: "Ponto União", banco: "", instrucao: "" }, B = { ...A, chave: "outra@exemplo.com" };
test("a chave cadastrada depois aparece no pedido antigo, e trocar a chave não muda o pedido que já tem a dele", async () => {
  const eq = await novaEquipe(); await eq.conta.update({ senhaHash: await guardarSenha(SENHA) }); const trocar = (RECEBER) => publicarRegras(eq.conta, { valores: { RECEBER }, motivo: "x", senha: SENHA });
  const loja = await novaEmpresa(), pedir = async (value) => (await loja.n.post(R, { unit: loja.unidades[0].id, value })).corpo, ver = async (id) => (await loja.n.get(`${R}/${id}`)).corpo.pix;
  const velha = await pedir(200), outra = await pedir(300); assert.equal(velha.pix, null);
  await trocar(A); assert.equal((await ver(velha.id)).chave, A.chave); assert.equal((await loja.n.get("/v1/empresa/saldo")).corpo.recargas.find((r) => r.id === velha.id).pix.chave, A.chave);
  assert.equal((await M.Cobranca.findByPk(velha.id)).receber, null, "ler não grava"); const deNovo = await pedir(200); assert.deepEqual([deNovo.id, deNovo.pix.chave], [velha.id, A.chave]);
  await trocar(B); assert.equal((await ver(velha.id)).chave, A.chave); assert.equal((await ver(outra.id)).chave, B.chave); assert.equal((await pedir(400)).pix.chave, B.chave);
});
test("recarga de empresa encerrada: a lista diz, o saldo não muda, e fica um aviso para devolver", async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe(), { id } = (await loja.n.post(R, { unit: loja.unidades[0].id, value: 200 })).corpo; await M.Empresa.update({ situacao: "encerrada" }, { where: { id: loja.empresa.id } });
  assert.equal((await eq.n.get("/v1/equipe/dinheiro/recargas")).corpo.itens[0].empresa.situacao, "encerrada"); assert.equal((await eq.n.post(`/v1/equipe/dinheiro/recargas/${id}/confirmar`, {})).status, 200);
  assert.equal(await M.Movimento.count(), 0); const p = (await eq.n.get("/v1/equipe/dinheiro/problemas")).corpo.itens; assert.deepEqual([p.length, p[0].tipo, p[0].detalhe.centavos], [1, "recarga-de-encerrada", 20000]);
});
// 28/12/2026: a chave Pix entrava sem tipo, e um número errado passava. A empresa pagaria para outra pessoa.
test("a chave precisa combinar com o tipo, e a empresa vê o tipo no pedido", async () => {
  const eq = await novaEquipe(); await eq.conta.update({ senhaHash: await guardarSenha(SENHA) }); const trocar = (RECEBER) => publicarRegras(eq.conta, { valores: { RECEBER }, motivo: "x", senha: SENHA });
  for (const [tipo, chave] of [["cnpj", "11.222.333/0001-80"], ["cpf", "111.111.111-11"], ["celular", "(51) 3333-4444"], ["email", "sem-arroba"], ["aleatoria", "123"]]) await assert.rejects(trocar({ ...A, tipo, chave }), { code: "chave-invalida" }, tipo);
  await trocar({ ...A, tipo: "cnpj", chave: "11.222.333/0001-81" }); await assert.rejects(trocar({ chave: "outra@exemplo.com" }), { code: "chave-invalida" }, "só a chave, com o tipo antigo");
  const loja = await novaEmpresa(), { pix } = (await loja.n.post(R, { unit: loja.unidades[0].id, value: 200 })).corpo; assert.deepEqual([pix.tipo, pix.chave], ["cnpj", "11.222.333/0001-81"]);
});
