import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { enviados } from "../../../src/providers/email/index.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { aparelhoFalso } from "../../apoio/aparelho-falso.js";
import { contaNova, CPF2, descer, limpar, modelos as M, navegador, novaEquipe, novoAutonomo, novoGestor, novaEmpresa, SENHA, subir } from "../../apoio/index.js";

before(subir); beforeEach(limpar); after(descer);
const RAIZ = "/v1/conta/biometria", ENTRAR = "/v1/acesso/biometria";
async function ligar(n, a = aparelhoFalso(), corpo = {}) {
  const o = await n.post(`${RAIZ}/opcoes`, corpo);
  if (o.status !== 200) return { a, r: o };
  return { a, o, r: await n.post(RAIZ, { desafio: o.corpo.desafio, resposta: a.criar(o.corpo.opcoes) }) };
}
async function entrar(a, extra = {}, n = navegador()) {
  const o = await n.post(`${ENTRAR}/opcoes`);
  const envio = { desafio: o.corpo.desafio, resposta: a.usar(o.corpo.opcoes), ...extra };
  return { n, envio, r: await n.post(ENTRAR, envio) };
}

test("liga o rosto, sai e entra só com ele", async () => {
  const { n } = await contaNova();
  const { a, o, r } = await ligar(n);
  assert.equal(r.status, 201);
  assert.deepEqual([o.corpo.opcoes.authenticatorSelection.userVerification, o.corpo.opcoes.authenticatorSelection.authenticatorAttachment, o.corpo.opcoes.rp.id], ["required", "platform", "localhost"]);
  assert.match(enviados.at(-1).assunto, /rosto ou digital/);
  const volta = await entrar(a);
  assert.equal(volta.r.status, 200);
  assert.equal(volta.r.corpo.email, "ana@exemplo.com");
  assert.equal((await volta.n.get("/v1/acesso/eu")).status, 200);
  assert.ok((await n.get(RAIZ)).corpo.itens[0].usadaEm);
});
test("não aceita sem rosto, de outro site, repetido, vencido nem trocado", async () => {
  const { n } = await contaNova();
  const { a } = await ligar(n);
  a.configurar({ rosto: false }); assert.equal((await entrar(a)).r.corpo.error, "chave-recusada"); a.configurar({ rosto: true });
  a.configurar({ site: "https://site-falso.exemplo" }); assert.equal((await entrar(a)).r.status, 401); a.configurar({ site: "http://localhost:3010" });
  const bom = await entrar(a);
  assert.equal((await navegador().post(ENTRAR, bom.envio)).status, 410, "a mesma resposta não vale duas vezes");
  const o = (await navegador().post(`${ENTRAR}/opcoes`)).corpo;
  adiantar(11 * 6e4);
  assert.equal((await navegador().post(ENTRAR, { desafio: o.desafio, resposta: a.usar(o.opcoes) })).status, 410);
  const impostor = aparelhoFalso(), o2 = (await navegador().post(`${ENTRAR}/opcoes`)).corpo;
  assert.equal((await navegador().post(ENTRAR, { desafio: o2.desafio, resposta: { ...impostor.usar(o2.opcoes), id: a.id, rawId: a.id } })).status, 401, "assinatura de outra chave");
});
test("dois envios ao mesmo tempo: só um entra", async () => {
  const { n } = await contaNova();
  const { a } = await ligar(n);
  const o = (await navegador().post(`${ENTRAR}/opcoes`)).corpo, resposta = a.usar(o.opcoes);
  const rs = await Promise.all([1, 2, 3].map(() => navegador().post(ENTRAR, { desafio: o.desafio, resposta })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 410, 410]);
});
test("sessão antiga pede a senha para ligar e para remover", async () => {
  const { n } = await contaNova();
  const { r } = await ligar(n);
  adiantar(11 * 6e4);
  const outro = await ligar(n);
  assert.deepEqual([outro.r.status, outro.r.corpo.error], [422, "confirme-senha"]);
  assert.equal((await ligar(n, aparelhoFalso(), { senha: "errada" })).r.status, 422);
  assert.equal((await ligar(n, aparelhoFalso(), { senha: SENHA })).r.status, 201);
  assert.equal((await n.delete(`${RAIZ}/${r.corpo.id}`)).status, 422);
  assert.equal((await n.delete(`${RAIZ}/${r.corpo.id}`, { senha: SENHA })).status, 204);
});
test("aparelho removido não entra mais e o front sabe tirar a chave velha", async () => {
  const { n } = await contaNova();
  const { a, r } = await ligar(n);
  assert.equal((await n.delete(`${RAIZ}/${r.corpo.id}`)).status, 204);
  assert.equal((await entrar(a)).r.corpo.error, "chave-removida");
});
test("ninguém vê, remove ou usa a chave de outra pessoa", async () => {
  const { n } = await contaNova();
  const { r, a } = await ligar(n);
  const outra = await novoAutonomo();
  assert.equal((await outra.n.get(RAIZ)).corpo.itens.length, 0);
  assert.equal((await outra.n.delete(`${RAIZ}/${r.corpo.id}`)).status, 404);
  await ligar(outra.n);
  const o = (await outra.n.post(`${RAIZ}/confirmar/opcoes`)).corpo;
  assert.equal((await outra.n.post(`${RAIZ}/confirmar`, { desafio: o.desafio, resposta: a.usar(o.opcoes) })).status, 401);
  const p = (await outra.n.post(`${RAIZ}/opcoes`)).corpo;
  assert.equal((await n.post(RAIZ, { desafio: p.desafio, resposta: aparelhoFalso().criar(p.opcoes) })).status, 410, "pergunta feita para outra conta");
});
test("cada conta entra na sua área, e a da equipe também pelo login comum", async () => {
  const { empresa } = await novaEmpresa();
  const g = await novoGestor(empresa, "gerente"), e = await novaEquipe();
  const { a, o } = await ligar(g.n);
  assert.match(o.corpo.opcoes.user.name, /\(empresa\)$/);
  assert.equal((await entrar(a, { tipo: "autonomo" })).r.corpo.error, "outra-area");
  assert.equal((await entrar(a, { tipo: "empresa" })).r.corpo.tipo, "empresa");
  const deles = await ligar(e.n);
  assert.equal((await entrar(deles.a)).r.corpo.tipo, "equipe"); // 25/12/2026: o login passou a ser um só
  assert.equal((await entrar(deles.a, { tipo: "equipe" })).r.status, 200);
});
test("com duas etapas, o rosto entra direto", async () => {
  const { n } = await contaNova();
  const { a } = await ligar(n);
  await n.post("/v1/conta/duas-etapas", { senha: SENHA });
  assert.equal((await entrar(a)).r.corpo.tipo, "autonomo");
});
test("o rosto vale no lugar da senha, uma vez, por cinco minutos", async () => {
  const { n } = await contaNova();
  const { a } = await ligar(n);
  const passe = async () => { const o = (await n.post(`${RAIZ}/confirmar/opcoes`)).corpo; return (await n.post(`${RAIZ}/confirmar`, { desafio: o.desafio, resposta: a.usar(o.opcoes) })).corpo.senha; };
  const senha = await passe();
  assert.equal((await n.post("/v1/conta/duas-etapas", { senha })).status, 200);
  assert.equal((await n.delete("/v1/conta/duas-etapas", { senha })).status, 422, "já foi usado");
  const velho = await passe(); adiantar(6 * 6e4);
  assert.equal((await n.delete("/v1/conta/duas-etapas", { senha: velho })).status, 422);
  const outra = await contaNova({ email: "b@exemplo.com", cpf: CPF2 }), meu = await passe();
  assert.equal((await outra.n.post("/v1/conta/duas-etapas", { senha: meu })).status, 422, "não vale em outra conta");
});
test("limite de aparelhos, conta excluída e nada do corpo guardado", async () => {
  const { conta, n } = await novoAutonomo();
  for (let i = 0; i < 10; i++) assert.equal((await ligar(n)).r.status, 201);
  assert.equal((await ligar(n)).r.corpo.error, "limite");
  assert.deepEqual(Object.keys((await M.ChaveAcesso.findOne()).get()).sort(), ["atualizadoEm", "chavePublica", "contaId", "contador", "credencial", "criadoEm", "id", "nome", "sincronizada", "transportes", "usadaEm"]);
  await conta.destroy();
  assert.equal(await M.ChaveAcesso.count(), 0);
});
