/** 28/12/2026. Quinhentas pessoas na mesma missão: quem já tinha perdido o lugar esperava a trava do banco, até 8 segundos, só para ouvir "não". */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
async function lotada() {
  const loja = await novaEmpresa(), dono = await novoAutonomo(), m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 30, vagas: 1 });
  assert.equal((await dono.n.post(`/v1/missoes/${m.id}/reserva`)).status, 201);
  return { loja, dono, m, caminho: `/v1/missoes/${m.id}/reserva` };
}
test("missão lotada responde na hora, mesmo com a missão travada por outra pessoa", async () => {
  const { m, caminho } = await lotada(), a = await novoAutonomo(), t = await M.sequelize.transaction();
  try {
    await M.Missao.findByPk(m.id, { lock: true, transaction: t });
    const r = await Promise.race([a.n.post(caminho), new Promise((ok) => setTimeout(ok, 3000, { status: "esperou a trava" }))]);
    assert.equal(r.status, 409); assert.equal(r.corpo.error, "lotada");
  } finally { await t.rollback(); }
});
test("lotada não esconde o motivo certo: já é dela, bloqueio e cancelada continuam iguais", async () => {
  const { loja, dono, m, caminho } = await lotada(), a = await novoAutonomo(), codigo = (r) => r.corpo.error;
  assert.equal(codigo(await dono.n.post(caminho)), "ja-reservada");
  await M.Relacao.create({ contaId: a.conta.id, empresaId: loja.empresa.id, tipo: "bloqueado" });
  assert.equal((await a.n.post(caminho)).status, 404, "o bloqueado nunca fica sabendo que a missão existe");
  await M.Missao.update({ canceladaEm: new Date() }, { where: { id: m.id } }); assert.equal(codigo(await (await novoAutonomo()).n.post(caminho)), "cancelada");
});
test("abriu um lugar: a próxima pessoa consegue", async () => {
  const { dono, caminho } = await lotada(); assert((await dono.n.delete(caminho)).status < 300);
  assert.equal((await (await novoAutonomo()).n.post(caminho)).status, 201);
});
