import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { sequelize } from "../../../src/models/index.js";
import { simular } from "../../../src/providers/email/index.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { CPF, SENHA, contaNova, descer, limpar, navegador, subir } from "../../apoio/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

before(subir); after(async () => { simular.caixa = false; await descer(); });
beforeEach(async () => { await limpar(); simular.caixa = true; });
const EMAIL = "ana@exemplo.com";
const abrir = async (email = EMAIL, senha = SENHA) => { const n = navegador(); return { n, r: await n.post("/v1/caixa/entrar", { email, senha }) }; };

test("desligada: só diz que está desligada", async () => {
  simular.caixa = false;
  const { n, r } = await abrir();
  assert.equal(r.status, 404);
  assert.deepEqual((await n.get("/v1/caixa")).corpo, { ligada: false });
});
test("quem criou a conta acha o código na caixa, com a mesma senha", async () => {
  const cadastro = navegador();
  await cadastro.post("/v1/acesso/cadastro", { tipo: "autonomo", email: EMAIL, senha: SENHA, cpf: CPF, aceite: VERSAO_LEGAL });
  const { n, r } = await abrir();
  assert.equal(r.status, 200);
  const [m] = r.corpo.mensagens;
  assert.match(m.codigo, /^\d{6}$/); assert.equal(m.vale, true); assert.equal(m.lida, false);
  assert.equal((await cadastro.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: m.codigo })).status, 200);
  const lida = (await n.get(`/v1/caixa/${m.id}`)).corpo;
  assert.equal(lida.lida, true); assert.match(lida.html, /<html/i); assert.equal(lida.para, EMAIL);
  assert.equal((await n.get("/v1/caixa")).corpo.mensagens.find((x) => x.id === m.id).lida, true);
  assert.equal(lida.vale, false, "código usado não aparece como se ainda servisse");
});
test("senha errada e conta que não existe respondem igual", async () => {
  await contaNova();
  const a = (await abrir(EMAIL, "outra-senha-9")).r, b = (await abrir("ninguem@exemplo.com")).r;
  assert.deepEqual([a.status, a.corpo.error, a.corpo.message], [b.status, b.corpo.error, b.corpo.message]); assert.equal(a.status, 401);
});
test("ninguém lê o e-mail de outra pessoa", async () => {
  await contaNova(); await contaNova({ email: "bia@exemplo.com", cpf: "111.444.777-35" });
  const ana = await abrir(), bia = await abrir("bia@exemplo.com");
  assert.equal((await bia.n.get(`/v1/caixa/${ana.r.corpo.mensagens[0].id}`)).status, 404);
  assert.equal((await navegador().get(`/v1/caixa/${ana.r.corpo.mensagens[0].id}`)).status, 401);
});
test("a caixa fecha sozinha depois de uma hora, e ao sair", async () => {
  await contaNova();
  const { n } = await abrir();
  await n.post("/v1/caixa/sair", {});
  assert.equal((await n.get("/v1/caixa")).corpo.email, "");
  const outra = await abrir(); adiantar(61 * 6e4);
  assert.deepEqual((await outra.n.get("/v1/caixa")).corpo, { ligada: true, email: "" });
});
test("no banco, o conteúdo fica cifrado", async () => {
  await contaNova();
  const [linhas] = await sequelize.query("SELECT conteudo_cifrado FROM caixa_mensagens");
  assert.ok(linhas.length); for (const l of linhas) assert.doesNotMatch(l.conteudo_cifrado.toString("latin1"), /ana@exemplo|código/);
});
