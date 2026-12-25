/** O gestor tira o próprio acesso. É revogação: o nome dele continua em tudo o que fez. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { agora } from "../../../src/utils/relogio.js";
import { SENHA, descer, entrarComo, limpar, modelos as M, navegador, novaEmpresa, novaMissao, novoGestor, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const HASH = await guardarSenha(SENHA);
const comSenha = async (x) => { await x.conta.update({ senhaHash: HASH }); return x; };
const dono = async (extra) => { const e = await novaEmpresa(extra); return comSenha({ ...e, gestor: await M.Gestor.findOne({ where: { empresaId: e.empresa.id, papel: "dono" } }) }); };
const tirar = (n, id, senha = SENHA) => n.delete(`/v1/empresa/gestores/${id}`, senha ? { senha } : {});

test("gerente e financeiro saem sozinhos, com a senha, e as sessões caem na hora", async () => {
  const e = await dono();
  for (const papel of ["gerente", "financeiro"]) {
    const g = await comSenha(await novoGestor(e.empresa, papel)), outroAparelho = await entrarComo(g.conta);
    assert.equal((await tirar(g.n, g.gestor.id, "")).status, 400);
    assert.equal((await tirar(g.n, g.gestor.id, "senha-errada-9")).corpo.error, "senha-incorreta");
    assert.equal((await tirar(g.n, g.gestor.id)).status, 204);
    for (const n of [g.n, outroAparelho]) assert.equal((await n.get("/v1/acesso/eu")).status, 401);
    await g.gestor.reload(); assert.ok(g.gestor.removidoEm); assert.ok(g.gestor.nome, "a linha e o nome ficam");
    const a = await M.Auditoria.findOne({ where: { acao: "gestor.remover", alvo: g.gestor.id } });
    assert.deepEqual([a.contaId, a.detalhe.proprio, a.detalhe.papel], [g.conta.id, true, papel]);
    assert.equal((await navegador().post("/v1/acesso/entrar", { email: g.conta.email, senha: SENHA })).corpo.error, "sem-empresa");
  }
});
test("sair não dá poder de tirar outra pessoa", async () => {
  const e = await dono(), g = await comSenha(await novoGestor(e.empresa, "gerente")), outro = await novoGestor(e.empresa, "financeiro"), alheia = await dono({ cnpj: "11222333000181" });
  assert.equal((await tirar(g.n, outro.gestor.id)).status, 403); assert.equal((await tirar(g.n, e.gestor.id)).status, 403);
  assert.equal((await tirar(e.n, alheia.gestor.id)).status, 404);
});
test("o último Responsável ativo não sai, e a recusa diz o que fazer", async () => {
  const e = await dono(), recusa = async (porque) => {
    const r = await tirar(e.n, e.gestor.id); assert.deepEqual([r.status, r.corpo.error], [422, "unico-responsavel"], porque);
    assert.match(r.corpo.message, /torne outro gestor Responsável/);
  };
  await recusa("sozinho");
  await novoGestor(e.empresa, "gerente"); await recusa("gerente não conta");
  const convite = await M.Gestor.create({ empresaId: e.empresa.id, nome: "Convidada", email: "convidada@exemplo.com", papel: "dono", conviteHash: "x".repeat(64), conviteVenceEm: new Date(agora().getTime() + 864e5) });
  await recusa("convite pendente não conta"); await convite.destroy();
  const b = await novoGestor(e.empresa, "dono");
  await b.conta.update({ situacao: "desativada" }); await recusa("conta desativada não conta");
  await b.conta.update({ situacao: "ativa", exclusaoPedidaEm: agora() }); await recusa("conta de saída não conta");
  await b.conta.update({ exclusaoPedidaEm: null });
  assert.equal((await tirar(e.n, e.gestor.id)).status, 204, "com outro Responsável ativo, sai");
});
test("passar o papel para outra pessoa libera a saída", async () => {
  const e = await dono(), g = await novoGestor(e.empresa, "gerente");
  assert.equal((await e.n.patch(`/v1/empresa/gestores/${g.gestor.id}`, { papel: "dono" })).status, 200);
  assert.equal((await tirar(e.n, e.gestor.id)).status, 204);
  assert.equal((await g.n.get("/v1/empresa")).corpo.gestores.length, 1);
});
test("quem saiu continua com o nome na missão que publicou", async () => {
  const e = await dono(), g = await comSenha(await novoGestor(e.empresa, "gerente"));
  const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], publicadaPor: g.gestor.id, publicadaPorNome: g.gestor.nome });
  assert.equal((await tirar(g.n, g.gestor.id)).status, 204);
  assert.equal((await M.Missao.findByPk(m.id)).publicadaPorNome, g.gestor.nome);
  const vista = (await e.n.get(`/v1/empresa/missoes/${m.id}`)).corpo; assert.equal(vista.by, g.gestor.nome, JSON.stringify(vista).slice(0, 200));
});
test("com a empresa desativada, quem quer sair ainda sai; tirar outra pessoa, não", async () => {
  const e = await dono(), g = await comSenha(await novoGestor(e.empresa, "gerente")), f = await novoGestor(e.empresa, "financeiro");
  await e.empresa.update({ situacao: "desativada" });
  assert.equal((await tirar(e.n, f.gestor.id)).corpo.error, "conta-desativada");
  assert.equal((await tirar(g.n, g.gestor.id)).status, 204);
});
test("quem saiu pode ser convidado de novo, com o mesmo e-mail", async () => {
  const e = await dono(), g = await comSenha(await novoGestor(e.empresa, "gerente")), email = g.conta.email;
  await tirar(g.n, g.gestor.id);
  const r = await e.n.post("/v1/empresa/gestores", { nome: "Volta Aqui", email, papel: "gerente" }); assert.equal(r.status, 201, JSON.stringify(r.corpo));
});
