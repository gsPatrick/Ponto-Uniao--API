import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Conta, Codigo, Sessao, sequelize } from "../../../src/models/index.js";
import { enviados } from "../../../src/providers/email/index.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { CNPJ, CPF, SENHA, codigoPara, contaNova, descer, fora, limpar, navegador, subir } from "../../apoio/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

before(subir); after(descer); beforeEach(limpar);
const EMAIL = "ana@exemplo.com";
const MIN = 6e4, DIA = 864e5;

test("ping, health e endereço que não existe", async () => {
  const n = navegador();
  assert.equal((await n.get("/v1/ping")).status, 200);
  assert.deepEqual((await n.get("/health")).corpo, { ok: true });
  const r = await n.get("/v1/nada");
  assert.equal(r.status, 404); assert.equal(r.corpo.error, "nao-existe");
});
test("cria conta, confirma o e-mail e entra", async () => {
  const { n, r } = await contaNova();
  assert.equal(r.status, 200);
  assert.deepEqual({ destino: r.corpo.destino, cadastro: r.corpo.cadastro, tipo: r.corpo.tipo }, { destino: "cadastro", cadastro: "dados", tipo: "autonomo" });
  assert.equal((await n.get("/v1/acesso/eu")).corpo.email, EMAIL);
});
test("o nome digitado ao criar a conta já vai para o cadastro", async () => {
  const { n } = await contaNova({ nome: "Ana Souza" });
  assert.equal((await n.get("/v1/cadastro")).corpo.nome, "Ana Souza");
  const loja = await contaNova({ tipo: "empresa", email: "loja@exemplo.com", nome: "Mercadinho da Ana" });
  const c = (await loja.n.get("/v1/cadastro")).corpo;
  assert.deepEqual([c.nome, c.razao], ["Mercadinho da Ana", "Mercado Modelo Ltda"]);
  assert.equal((await navegador().post("/v1/acesso/cadastro", { tipo: "autonomo", nome: "Ana", email: "x@exemplo.com", senha: SENHA, cpf: CPF, aceite: VERSAO_LEGAL })).corpo.campo, "nome");
});
test("CPF: inválido, livre e ocupado só depois de confirmado", async () => {
  const n = navegador();
  assert.equal((await n.post("/v1/acesso/cpf", { cpf: "111.111.111-11" })).corpo.message, "Este CPF não existe. Confira os números.");
  await n.post("/v1/acesso/cadastro", { tipo: "autonomo", email: EMAIL, senha: SENHA, cpf: CPF, aceite: VERSAO_LEGAL });
  assert.equal((await n.post("/v1/acesso/cpf", { cpf: CPF })).status, 200, "sem confirmar, não segura o CPF");
  await n.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: codigoPara(EMAIL) });
  const r = await n.post("/v1/acesso/cpf", { cpf: CPF });
  assert.equal(r.status, 409); assert.equal(r.corpo.message, "Este CPF já tem conta.");
});
test("dois cadastros do mesmo CPF: só o primeiro a confirmar fica", async () => {
  const [a, b] = [navegador(), navegador()];
  const dados = (email) => ({ tipo: "autonomo", email, senha: SENHA, cpf: CPF, aceite: VERSAO_LEGAL });
  await a.post("/v1/acesso/cadastro", dados("a@exemplo.com")); await b.post("/v1/acesso/cadastro", dados("b@exemplo.com"));
  const rs = await Promise.all([["a@exemplo.com", a], ["b@exemplo.com", b]].map(([email, n]) => n.post("/v1/acesso/codigo/conferir", { email, uso: "cadastro", code: codigoPara(email) })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
});
test("CNPJ: consulta, empresa inativa, fora do ar e sem vazar sócios", async () => {
  const n = navegador();
  const ok = await n.post("/v1/acesso/cnpj", { cnpj: "11.222.333/0001-81" });
  assert.equal(ok.corpo.razao, "Mercado Modelo Ltda"); assert(!JSON.stringify(ok.corpo).includes("SEGREDO"));
  fora.cnpjInativo = true;
  assert.equal((await n.post("/v1/acesso/cnpj", { cnpj: "00.000.000/0001-91" })).status, 422);
  fora.cnpjFora = true;
  assert.equal((await n.post("/v1/acesso/cnpj", { cnpj: "11.444.777/0001-61" })).status, 502);
});
test("código errado gasta tentativa, e a sexta não vale nem com o certo", async () => {
  const n = navegador();
  await n.post("/v1/acesso/cadastro", { tipo: "autonomo", email: EMAIL, senha: SENHA, cpf: CPF, aceite: VERSAO_LEGAL });
  const certo = codigoPara(EMAIL), errado = certo === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await n.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: errado })).corpo.message, "Código incorreto. Confira os números e tente de novo.");
  assert.equal((await n.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: certo })).status, 410);
});
test("código vence, e reenviar espera 30 segundos", async () => {
  const n = navegador();
  await n.post("/v1/acesso/cadastro", { tipo: "autonomo", email: EMAIL, senha: SENHA, cpf: CPF, aceite: VERSAO_LEGAL });
  const cedo = await n.post("/v1/acesso/codigo", { email: EMAIL, uso: "cadastro" });
  assert.equal(cedo.status, 429); assert(Number(cedo.cabecalhos.get("retry-after")) > 0);
  const velho = codigoPara(EMAIL);
  adiantar(11 * MIN);
  assert.equal((await n.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: velho })).status, 410);
  assert.equal((await n.post("/v1/acesso/codigo", { email: EMAIL, uso: "cadastro" })).status, 200);
  assert.equal((await n.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: codigoPara(EMAIL) })).status, 200);
});
test("ninguém confirma um cadastro refeito por outra pessoa", async () => {
  const [vitima, ladrao] = [navegador(), navegador()];
  const corpo = { tipo: "autonomo", email: EMAIL, cpf: CPF, aceite: VERSAO_LEGAL };
  await vitima.post("/v1/acesso/cadastro", { ...corpo, senha: SENHA });
  await ladrao.post("/v1/acesso/cadastro", { ...corpo, senha: "senha-do-ladrao" });
  assert.equal((await vitima.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: codigoPara(EMAIL) })).status, 400);
});
test("entrar: senha errada, conta que não existe e muitas tentativas", async () => {
  await contaNova(); const n = navegador();
  const [a, b] = [await n.post("/v1/acesso/entrar", { email: EMAIL, senha: "errada-123" }), await n.post("/v1/acesso/entrar", { email: "nao@existe.com", senha: "errada-123" })];
  assert.equal(a.status, 401); assert.deepEqual(a.corpo, b.corpo);
  assert.equal((await n.post("/v1/acesso/entrar", { email: "ANA@exemplo.com ", senha: SENHA })).status, 200);
  for (let i = 0; i < 9; i++) await n.post("/v1/acesso/entrar", { email: EMAIL, senha: "errada-123" });
  assert.equal((await n.post("/v1/acesso/entrar", { email: EMAIL, senha: SENHA })).status, 429);
});
test("esqueci a senha: resposta igual, troca e derruba os aparelhos", async () => {
  const { n } = await contaNova(); adiantar(MIN);
  const outro = navegador();
  const [a, b] = [await outro.post("/v1/acesso/codigo", { email: EMAIL, uso: "senha" }), await outro.post("/v1/acesso/codigo", { email: "nao@existe.com", uso: "senha" })];
  assert.deepEqual([a.status, a.corpo], [b.status, b.corpo]);
  const { permissao } = (await outro.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "senha", code: codigoPara(EMAIL) })).corpo;
  assert.equal((await outro.post("/v1/acesso/senha", { permissao, senha: "curta" })).corpo.campo, "senha");
  assert.equal((await outro.post("/v1/acesso/senha", { permissao, senha: "senha-nova-123" })).status, 204);
  assert.equal((await outro.post("/v1/acesso/senha", { permissao, senha: "senha-nova-456" })).status, 410, "o passe só vale uma vez");
  assert.equal((await n.get("/v1/acesso/eu")).status, 401);
  assert.equal((await n.post("/v1/acesso/entrar", { email: EMAIL, senha: "senha-nova-123" })).status, 200);
});
test("duas etapas: sem o código não entra", async () => {
  const { n } = await contaNova();
  assert.equal((await n.post("/v1/conta/duas-etapas", { senha: "errada-123" })).status, 422);
  assert.equal((await n.post("/v1/conta/duas-etapas", { senha: SENHA })).status, 200);
  const outro = navegador(), estranho = navegador();
  const r = await outro.post("/v1/acesso/entrar", { email: EMAIL, senha: SENHA });
  assert.deepEqual(r.corpo, { duasEtapas: true }); assert.equal((await outro.get("/v1/acesso/eu")).status, 401);
  const code = codigoPara(EMAIL);
  assert.equal((await estranho.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "duasEtapas", code })).status, 400, "código sem a senha não abre");
  assert.equal((await outro.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "duasEtapas", code })).status, 200);
});
test("sair, aparelhos e sessão parada", async () => {
  const { n } = await contaNova(); const outro = navegador({ "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0) Safari/605" });
  await outro.post("/v1/acesso/entrar", { email: EMAIL, senha: SENHA });
  const { itens } = (await n.get("/v1/conta/sessoes")).corpo;
  assert.equal(itens.length, 2); assert.equal(itens.find((s) => !s.atual).aparelho, "iPhone");
  assert.equal((await n.delete(`/v1/conta/sessoes/${itens.find((s) => !s.atual).id}`)).status, 204);
  assert.equal((await outro.get("/v1/acesso/eu")).status, 401);
  adiantar(91 * DIA); assert.equal((await n.get("/v1/acesso/eu")).status, 401);
  await limpar(); const c = await contaNova();
  assert.equal((await c.n.post("/v1/acesso/sair")).status, 204); assert.equal((await c.n.get("/v1/acesso/eu")).status, 401);
});
test("as duas áreas ficam abertas no mesmo navegador", async () => {
  const { n } = await contaNova();
  await n.post("/v1/acesso/cadastro", { tipo: "empresa", email: EMAIL, senha: SENHA, cnpj: CNPJ, aceite: VERSAO_LEGAL });
  await n.post("/v1/acesso/codigo/conferir", { email: EMAIL, uso: "cadastro", code: codigoPara(EMAIL) });
  assert.equal((await n.get("/v1/acesso/eu", { "x-area": "autonomo" })).corpo.tipo, "autonomo");
  assert.equal((await n.get("/v1/acesso/eu", { "x-area": "empresa" })).corpo.tipo, "empresa");
  assert.equal((await n.get("/v1/acesso/eu")).status, 401, "sem dizer a área, não adivinha");
});
test("preferências: junta, separa por aparelho, recusa o desconhecido e restaura", async () => {
  const { n } = await contaNova(); const outro = navegador();
  await outro.post("/v1/acesso/entrar", { email: EMAIL, senha: SENHA });
  await Promise.all([n.patch("/v1/conta/preferencias", { tema: "tarde", vibrar: false }), outro.patch("/v1/conta/preferencias", { meta: 500 })]);
  const [a, b] = [(await n.get("/v1/conta/preferencias")).corpo, (await outro.get("/v1/conta/preferencias")).corpo];
  assert.deepEqual([a.tema, a.meta, a.vibrar], ["tarde", 500, false]); assert.deepEqual([b.tema, b.vibrar], ["tarde", undefined]);
  assert.equal((await n.patch("/v1/conta/preferencias", { conta: "ativa" })).status, 400);
  assert.equal((await n.patch("/v1/conta/preferencias", { vagas: true })).corpo.campo, "vagas", "opção da empresa não vale para o autônomo");
  const r = (await n.post("/v1/conta/preferencias/restaurar")).corpo; assert.deepEqual([r.tema, r.meta], [undefined, 500]);
});
test("trocar o e-mail pede senha, confirma no novo e avisa o antigo", async () => {
  const { n } = await contaNova();
  assert.equal((await n.post("/v1/conta/contato", { email: "nova@exemplo.com", senha: "errada-123" })).status, 422);
  assert.equal((await n.post("/v1/conta/contato", { email: "nova@exemplo.com", senha: SENHA })).status, 200);
  assert.equal((await n.post("/v1/conta/contato/confirmar", { code: codigoPara("nova@exemplo.com") })).corpo.email, "nova@exemplo.com");
  assert(enviados.some((e) => e.para === EMAIL && e.assunto === "Seu e-mail mudou"));
});
test("outro site não grava usando o cookie", async () => {
  const { n } = await contaNova();
  assert.equal((await n.patch("/v1/conta/preferencias", { tema: "tarde" }, { origin: "https://golpe.com" })).status, 403);
  assert.equal((await n.patch("/v1/conta/preferencias", { tema: "tarde" }, { origin: "http://localhost:3010" })).status, 200);
});
test("nada sensível fica aberto no banco", async () => {
  await contaNova();
  const tudo = JSON.stringify([await Conta.findAll({ raw: true }), await Sessao.findAll({ raw: true }), await Codigo.findAll({ raw: true })]);
  for (const v of ["52998224725", CPF, SENHA, codigoPara(EMAIL)]) assert(!tudo.includes(v));
});
test("JSON quebrado, tipo errado e texto de ataque não derrubam", async () => {
  const n = navegador();
  assert.equal((await n.post("/v1/acesso/entrar", Buffer.from("{quebrado"), { "content-type": "application/json" })).status, 400);
  assert.equal((await n.post("/v1/acesso/entrar", { email: { $ne: 1 }, senha: ["x"] })).status, 400);
  assert.equal((await n.post("/v1/acesso/entrar", { email: "a'; DROP TABLE contas;--@x.com", senha: "x" })).status, 400);
  const [[{ n: contas }]] = await sequelize.query("SELECT count(*)::int n FROM contas"); assert.equal(contas, 0);
});
