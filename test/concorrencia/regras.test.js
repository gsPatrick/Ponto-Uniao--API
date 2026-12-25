import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { after, before, beforeEach, test } from "node:test";
import { promisify } from "node:util";
import { RESERVA_DIAS } from "../../src/config/regras.js";
import { atualizar } from "../../src/features/conteudo/conteudo-atual.service.js";
import { regrasAgora, regrasDe } from "../../src/features/regras/regras.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

const { RegraVersao, sequelize } = M, R = "/v1/equipe/regras";
before(subir); after(descer); beforeEach(limpar);
const publicar = (e, base, valores) => e.n.post(R, { base, valores, motivo: "Combinado com o cliente" });

test("dois administradores salvando juntos: um passa, o outro recebe 409 com a diferença", async () => {
  const [a, b] = [await novaEquipe(), await novaEquipe()];
  const rs = await Promise.all([publicar(a, 1, { TAXA_MISSAO_PCT: 12 }), publicar(b, 1, { TAXA_MISSAO_PCT: 14 })]);
  assert.deepEqual(rs.map((r) => r.status).toSorted(), [201, 409]); const nao = rs.find((r) => r.status === 409).corpo;
  assert.equal(nao.error, "regra-mudou"); assert.equal(nao.versao, 2); assert.equal(nao.mudancas[0].regra, "TAXA_MISSAO_PCT"); assert.equal(await RegraVersao.count(), 2);
  const muitos = await Promise.all(Array.from({ length: 8 }, (_, i) => publicar(i % 2 ? a : b, 2, { RESERVA_DIAS: 10 + i }))); assert.equal(muitos.filter((r) => r.status === 201).length, 1); assert.equal(await RegraVersao.count(), 3);
  // A mesma pessoa repete porque a resposta se perdeu: não é conflito nem versão nova.
  const certo = (await regrasAgora()).valores.RESERVA_DIAS, repete = await publicar(a, 2, { RESERVA_DIAS: certo }); assert.deepEqual([repete.status, repete.corpo.versao], [201, 3]); assert.equal(await RegraVersao.count(), 3);
});
test("troca no meio de uma transação: ela termina inteira na regra em que começou, e a próxima já usa a nova", async () => {
  const pessoa = await novoAutonomo(), loja = await novaEmpresa(), missao = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0] });
  const p = await sequelize.transaction(async (transaction) => {
    const antes = await regrasAgora(transaction);
    await trocarRegras({ CANCELA_ATE_H: 6 });
    const depois = await regrasAgora(transaction); assert.equal(depois.versao, antes.versao); assert.equal(depois.valores.CANCELA_ATE_H, 2);
    return M.Participacao.create({ missaoId: missao.id, contaId: pessoa.conta.id, situacao: "reservada", regraVersao: depois.versao }, { transaction });
  });
  await p.reload(); assert.equal(regrasDe(p.regraVersao).CANCELA_ATE_H, 2);
  await sequelize.transaction(async (transaction) => assert.equal((await regrasAgora(transaction)).valores.CANCELA_ATE_H, 6));
  const nova = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0] }); await nova.reload(); await missao.reload(); assert.deepEqual([missao.regraVersao, nova.regraVersao], [1, 2]);
});
test("outra cópia da API trocou: esta já grava com a nova, e o formulário também", async () => {
  await atualizar(); const e = await novaEquipe();
  const codigo = `import { publicarRegras } from "./src/features/regras/regras.service.js"; import { sequelize } from "./src/models/index.js"; await publicarRegras({ id: null, email: "outra" }, { valores: { RESERVA_DIAS: 11 }, motivo: "outra cópia" }); await sequelize.close();`;
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e", codigo], { env: process.env });
  assert.equal(RESERVA_DIAS, 5, "o valor de mostrar ainda não releu"); assert.equal((await regrasAgora()).valores.RESERVA_DIAS, 11);
  await e.n.post(`${R}/previa`, { valores: { RESERVA_DIAS: 12 } }); assert.equal(RESERVA_DIAS, 11, "todo pedido que grava relê antes");
});
