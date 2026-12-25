/** Dois Responsáveis mexendo no acesso ao mesmo tempo: a empresa nunca fica sem ninguém. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { guardarSenha } from "../../src/utils/cripto.js";
import { SENHA, descer, limpar, modelos as M, novaEmpresa, novoGestor, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const HASH = await guardarSenha(SENHA);
const sair = (x, id = x.gestor.id) => x.n.delete(`/v1/empresa/gestores/${id}`, { senha: SENHA });
/** Uma empresa com `n` Responsáveis que já entraram. */
async function comDonos(n) {
  const e = await novaEmpresa(), donos = [];
  for (let i = 0; i < n; i++) donos.push(i ? await novoGestor(e.empresa, "dono") : { ...e, gestor: await M.Gestor.findOne({ where: { empresaId: e.empresa.id, papel: "dono" } }) });
  for (const d of donos) await d.conta.update({ senhaHash: HASH });
  return { empresa: e.empresa, donos };
}
const ficaram = (empresa) => M.Gestor.count({ where: { empresaId: empresa.id, papel: "dono", removidoEm: null } });

test("dois Responsáveis saem ao mesmo tempo: um sai, o outro fica", async () => {
  for (let volta = 0; volta < 5; volta++) {
    await limpar();
    const { empresa, donos } = await comDonos(2);
    const r = await Promise.all(donos.map((d) => sair(d)));
    assert.deepEqual(r.map((x) => x.status).sort(), [204, 422], JSON.stringify(r.map((x) => x.corpo)));
    assert.equal(r.find((x) => x.status === 422).corpo.error, "unico-responsavel");
    assert.equal(await ficaram(empresa), 1);
  }
});
test("cinco saem juntos: sempre resta um", async () => {
  const { empresa, donos } = await comDonos(5);
  const r = await Promise.all(donos.map((d) => sair(d)));
  assert.equal(r.filter((x) => x.status === 204).length, 4); assert.equal(await ficaram(empresa), 1);
});
test("um tira o outro no mesmo instante em que o outro tira ele: resta um", async () => {
  const { empresa, donos: [a, b] } = await comDonos(2);
  await Promise.all([sair(a, b.gestor.id), sair(b, a.gestor.id)]);
  assert.equal(await ficaram(empresa), 1);
});
test("um sai enquanto o outro deixa o papel, ou exclui a conta: resta um Responsável", async () => {
  for (const outro of [(b) => b.n.patch(`/v1/empresa/gestores/${b.gestor.id}`, { papel: "gerente" }), (b) => b.n.post("/v1/conta/excluir", { senha: SENHA, confirmacao: "EXCLUIR" })]) {
    await limpar();
    const { empresa, donos: [a, b] } = await comDonos(2);
    const r = await Promise.all([sair(a), outro(b)]);
    assert.equal(r.filter((x) => x.status < 300).length, 1, JSON.stringify(r.map((x) => [x.status, x.corpo])));
    assert.equal(await ficaram(empresa), 1);
  }
});
