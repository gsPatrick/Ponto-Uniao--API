/** 27/12/2026: o painel dizia "crie outro acesso de admin", e só o servidor criava. Agora um dono dá e tira o acesso, e ninguém sabe a senha de outro. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { enviados } from "../../src/providers/email/index.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { adiantar } from "../../src/utils/relogio.js";
import { SENHA, codigoPara, descer, limpar, modelos as M, navegador, novaEquipe, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const URL = "/v1/equipe/acessos", NOVA = "Outra-senha-9", hash = await guardarSenha(SENHA), para = "nova@pontouniao.com.br";
const dono = async (o = { dono: true }) => { const e = await novaEquipe(o); await e.conta.update({ senhaHash: hash }); return e; };
const conta = () => M.Conta.findOne({ where: { email: para, tipo: "equipe" } });

test("o dono dá o acesso com a senha dele; a pessoa cria a própria senha e entra com o código", async () => {
  const d = await dono(), n = navegador();
  assert.equal((await d.n.post(URL, { email: para, senha: "errada-demais" })).corpo.error, "senha-incorreta"); assert.equal(await conta(), null);
  const r = await d.n.post(URL, { email: ` ${para.toUpperCase()} `, senha: SENHA }); assert.equal(r.status, 201); assert.deepEqual(r.corpo.contas.find((c) => c.email === para).dono, false); assert(!JSON.stringify(r.corpo).includes("senha"));
  assert(enviados.some((e) => JSON.stringify(e).includes(para) && /acesso ao painel/i.test(JSON.stringify(e))));
  assert.equal((await n.post("/v1/acesso/codigo", { email: para, uso: "senha" })).status, 200);
  const p = await n.post("/v1/acesso/codigo/conferir", { email: para, uso: "senha", code: codigoPara(para) }); assert.equal(p.status, 200, JSON.stringify(p.corpo));
  assert((await n.post("/v1/acesso/senha", { permissao: p.corpo.permissao, senha: NOVA })).status < 300);
  assert.equal((await n.post("/v1/acesso/entrar", { email: para, senha: NOVA })).corpo.duasEtapas, true);
  assert.equal((await n.post("/v1/acesso/codigo/conferir", { email: para, uso: "duasEtapas", code: codigoPara(para) })).corpo.tipo, "equipe");
  assert.equal((await M.Auditoria.findOne({ where: { acao: "equipe.acesso.criar" } })).contaId, d.conta.id);
});
test("quem não é dono não dá nem tira; e-mail repetido é recusado, mesmo com dois ao mesmo tempo", async () => {
  const e = await dono({}), d = await dono(); assert.equal((await e.n.post(URL, { email: para, senha: SENHA })).corpo.error, "so-o-dono"); assert.equal((await e.n.put(`${URL}/${d.conta.id}`, { ativo: false, senha: SENHA })).status, 403);
  const rs = await Promise.all([1, 2].map(() => d.n.post(URL, { email: para, senha: SENHA }))); assert.deepEqual(rs.map((r) => r.status).toSorted(), [201, 422]); assert.equal(await M.Conta.count({ where: { email: para } }), 1);
  assert.equal((await d.n.post(URL, { email: para, senha: SENHA })).corpo.error, "ja-tem-acesso"); assert.equal((await d.n.post(URL, { email: "sem-arroba", senha: SENHA })).status, 400);
});
test("desativar tira na hora, fecha a entrada e a senha nova; reativar devolve; dono e você mesmo não saem", async () => {
  const d = await dono(), x = await dono({}), u = `${URL}/${x.conta.id}`, n = navegador(), entrar = async () => { adiantar(61e3); const r = await n.post("/v1/acesso/entrar", { email: x.conta.email, senha: SENHA }); assert(r.status < 500 && r.status !== 429, JSON.stringify(r.corpo)); return r; };
  assert.equal((await entrar()).corpo.duasEtapas, true); assert.equal((await x.n.get("/v1/equipe/uso")).status, 200);
  assert.equal((await d.n.put(u, { ativo: false, senha: SENHA })).status, 200); assert.equal((await x.n.get("/v1/equipe/uso")).status, 401); assert.equal((await entrar()).corpo.error, "senha-incorreta");
  const antes = enviados.length; await n.post("/v1/acesso/codigo", { email: x.conta.email, uso: "senha" }); assert.equal(enviados.length, antes);
  assert.equal((await d.n.post(URL, { email: x.conta.email, senha: SENHA })).corpo.error, "ja-tem-acesso");
  assert.equal((await d.n.put(u, { ativo: true, senha: SENHA })).status, 200); assert.equal((await entrar()).corpo.duasEtapas, true);
  const outro = await dono(); assert.equal((await d.n.put(`${URL}/${outro.conta.id}`, { ativo: false, senha: SENHA })).corpo.error, "e-dono"); assert.equal((await d.n.put(`${URL}/${d.conta.id}`, { ativo: false, senha: SENHA })).corpo.error, "voce-mesmo");
});
