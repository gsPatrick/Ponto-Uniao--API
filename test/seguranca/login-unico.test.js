/** O login é um só, e o papel da conta decide a área. Até o código ser conferido, nada pode contar que a conta é da equipe. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { enviados } from "../../src/providers/email/index.js";
import { VERSAO_LEGAL } from "../../src/config/regras.js";
import { sessoesQueValem } from "../../src/features/eventos/eventos-alcance.service.js";
import { publicarRegras } from "../../src/features/regras/regras.service.js";
import { conferencias, guardarSenha } from "../../src/utils/cripto.js";
import { adiantar } from "../../src/utils/relogio.js";
import { aparelhoFalso } from "../apoio/aparelho-falso.js";
import { CPF, SENHA, codigoPara, contaNova, descer, limpar, modelos as M, navegador, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const EQ = "dona@exemplo.com", ANA = "ana@exemplo.com", NADA = "ninguem@exemplo.com", MIN = 6e4, HORA = 36e5, PAINEL = "/v1/equipe/filas";
const hash = await guardarSenha(SENHA);
const equipe = (extra) => M.Conta.create({ tipo: "equipe", email: EQ, senhaHash: hash, emailConfirmadoEm: new Date(), duasEtapas: true, ...extra });
const entrar = (n, email = EQ, senha = SENHA, extra = {}) => n.post("/v1/acesso/entrar", { email, senha, ...extra });
const conferir = (n, code, email = EQ, extra = {}) => n.post("/v1/acesso/codigo/conferir", { email, uso: "duasEtapas", code, ...extra });
const errado = (code) => (code === "000000" ? "000001" : "000000");
const visto = (r) => [r.status, r.corpo, r.cabecalhos.get("set-cookie")?.replace(/ponto_pedido=[^;]+/, "ponto_pedido=x").replace(/Expires=[^;]+/, "") ?? null];
async function dentro(n = navegador()) { assert.deepEqual((await entrar(n)).corpo, { duasEtapas: true }); const r = await conferir(n, codigoPara(EQ)); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return { n, r }; }
const acoes = async () => (await M.Auditoria.findAll({ order: [["id", "ASC"]] })).map((a) => a.acao);

test("a equipe entra pelo login comum, e a área só aparece depois do código", async () => {
  await equipe({ duasEtapas: false }); const n = navegador(), r = await entrar(n);
  assert.deepEqual([r.status, r.corpo], [200, { duasEtapas: true }], "o código é obrigatório mesmo com a coluna desligada");
  assert.equal(n.cookies.has("ponto_equipe"), false); assert.equal((await n.get(PAINEL)).status, 401); assert.doesNotMatch(JSON.stringify([...r.cabecalhos]), /equipe/);
  const c = await conferir(n, codigoPara(EQ)); assert.deepEqual([c.status, c.corpo.tipo, c.corpo.destino], [200, "equipe", "area"]);
  assert.ok(n.cookies.has("ponto_equipe")); assert.equal((await n.get(PAINEL)).status, 200);
});
test("conta da equipe com e-mail por confirmar também não entra sem código", async () => {
  await equipe({ emailConfirmadoEm: null, duasEtapas: false }); const n = navegador();
  assert.deepEqual((await entrar(n)).corpo, { duasEtapas: true }); assert.equal(n.cookies.has("ponto_equipe"), false);
  assert.equal((await n.post("/v1/acesso/codigo/conferir", { email: EQ, uso: "cadastro", code: codigoPara(EQ) })).status, 400);
});
test("senha errada: equipe, autônomo e conta que não existe respondem igual, com ou sem tipo", async () => {
  await equipe(); await contaNova();
  for (const extra of [{}, { tipo: "equipe" }, { tipo: "autonomo" }]) {
    const [a, b, c] = await Promise.all([EQ, ANA, NADA].map((e) => entrar(navegador(), e, "errada-123", extra)));
    assert.deepEqual(visto(a), visto(b)); assert.deepEqual(visto(a), visto(c)); assert.equal(a.status, 401);
  }
});
test("senha certa: a equipe responde como qualquer conta com duas etapas", async () => {
  await equipe(); await contaNova(); await M.Conta.update({ duasEtapas: true }, { where: { email: ANA } });
  assert.deepEqual(visto(await entrar(navegador())), visto(await entrar(navegador(), ANA)));
});
test("a senha é conferida o mesmo número de vezes: a demora não conta quem existe", async () => {
  await equipe(); await contaNova(); await M.Conta.create({ tipo: "gestor", email: ANA, senhaHash: hash, emailConfirmadoEm: new Date() }); let n = 0; const somar = () => { n++; };
  const contarDe = async (...tudo) => { n = 0; await entrar(navegador(), ...tudo); return n; };
  conferencias.subscribe(somar); // conta as conferências: o relógio falhava com a máquina ocupada
  try {
    for (const e of [EQ, ANA, NADA]) assert.deepEqual([await contarDe(e, "errada-123"), await contarDe(e, "errada-123", { tipo: "equipe" }), await contarDe(e, "errada-123", { tipo: "autonomo" })], [3, 1, 1], e);
    assert.deepEqual([await contarDe(EQ, SENHA), await contarDe(ANA, SENHA)], [3, 3]);
  } finally { conferencias.unsubscribe(somar); }
});
test("código: sem ter começado a entrada, a resposta é a mesma para todos e não gasta a tentativa de quem começou", async () => {
  await equipe(); await contaNova(); const n = navegador(); await entrar(n); const certo = codigoPara(EQ);
  for (const extra of [{}, { tipo: "equipe" }]) for (let i = 0; i < 4; i++) {
    const [a, b, c] = await Promise.all([EQ, ANA, NADA].map((e) => conferir(navegador(), i ? errado(certo) : certo, e, extra))); assert.equal(a.status, 400); assert.deepEqual(visto(a), visto(b)); assert.deepEqual(visto(a), visto(c));
  }
  assert.equal((await conferir(n, certo)).status, 200, "oito erros de fora não queimaram o código");
});
test("código da equipe: cinco erros, prazo e uso único", async () => {
  await equipe(); const n = navegador(); await entrar(n); const certo = codigoPara(EQ);
  for (let i = 0; i < 5; i++) assert.equal((await conferir(n, errado(certo))).status, 400);
  assert.equal((await conferir(n, certo)).status, 410); adiantar(MIN);
  await entrar(n); const outro = codigoPara(EQ); adiantar(11 * MIN); assert.equal((await conferir(n, outro)).status, 410);
  const { n: m } = await dentro(); assert.notEqual((await conferir(m, codigoPara(EQ))).status, 200);
});
test("senha nova: pedido e código errado respondem igual para todos, até acabar", async () => {
  await equipe(); await contaNova(); adiantar(MIN); const todos = [EQ, ANA, NADA], juntos = (fazer) => Promise.all(todos.map(fazer)), iguais = (rs, s) => { assert.equal(rs[0].status, s); for (const r of rs) assert.deepEqual(visto(r), visto(rs[0])); };
  const ip = () => navegador(), conf = (e) => ip().post("/v1/acesso/codigo/conferir", { email: e, uso: "senha", code: "000000" });
  iguais(await juntos(conf), 410);
  iguais(await juntos((e) => ip().post("/v1/acesso/codigo", { email: e, uso: "senha" })), 200);
  for (let i = 0; i < 5; i++) iguais(await juntos(conf), 400);
  iguais(await juntos(conf), 410);
});
test("senha nova da equipe: não dá sessão, derruba as abertas, e a entrada pede o código", async () => {
  await equipe(); const { n } = await dentro(); adiantar(MIN); const m = navegador();
  await m.post("/v1/acesso/codigo", { email: EQ, uso: "senha" });
  const { permissao } = (await m.post("/v1/acesso/codigo/conferir", { email: EQ, uso: "senha", code: codigoPara(EQ) })).corpo;
  assert.equal((await m.post("/v1/acesso/senha", { permissao, senha: "senha-nova-123" })).status, 204);
  assert.equal(m.cookies.has("ponto_equipe"), false); assert.equal((await n.get(PAINEL)).status, 401);
  assert.deepEqual((await entrar(m, EQ, "senha-nova-123")).corpo, { duasEtapas: true });
});
test("quem erra de fora não tranca quem já entrou; de fora, a décima primeira para", async () => {
  await equipe(); const { n } = await dentro(); adiantar(MIN); const f = navegador();
  await M.Sessao.update({ encerradaEm: new Date() }, { where: {} }); await limparIp();
  const rs = []; for (let i = 0; i < 11; i++) rs.push((await entrar(f, EQ, "errada-123")).status);
  assert.deepEqual([rs.at(-2), rs.at(-1)].includes(429), true); assert.equal((await entrar(navegador())).status, 429, "nem com a senha certa, em navegador novo");
  await limparIp(); assert.deepEqual((await entrar(n)).corpo, { duasEtapas: true });
  for (let i = 0; i < 8; i++) await entrar(n, EQ, "errada-123"); assert.equal((await entrar(n)).status, 429, "o conhecido também tem limite");
  const [a, b] = [await entrar(f), await (async () => { await limparIp(); for (let i = 0; i < 10; i++) await entrar(f, NADA, "errada-123"); return entrar(f, NADA); })()]; assert.deepEqual([a.status, a.corpo.error, a.corpo.message], [b.status, b.corpo.error, b.corpo.message]);
});
test("a marca do aparelho vale para um e-mail e não pode ser inventada", async () => {
  await equipe(); await contaNova(); const { n } = await dentro(); const marca = n.cookies.get("ponto_aparelho"); await limparIp();
  for (let i = 0; i < 10; i++) await entrar(navegador(), ANA, "errada-123"); await limparIp();
  for (const valor of [marca, `inventada.${marca.split(".")[1]}`, "x"]) { const f = navegador(); f.cookies.set("ponto_aparelho", valor); assert.equal((await entrar(f, ANA)).status, 429); }
});
test("pedir muitos códigos de senha nova não impede a equipe de entrar", async () => {
  await equipe(); for (let i = 0; i < 9; i++) { await navegador().post("/v1/acesso/codigo", { email: EQ, uso: "senha" }); adiantar(MIN); }
  assert.deepEqual((await entrar(navegador())).corpo, { duasEtapas: true });
});
test("mesmo e-mail e senha em outra área: não conta que há equipe, e cada área abre a sua", async () => {
  const { n: ana } = await contaNova({ email: EQ }); assert.equal(ana.cookies.has("ponto_autonomo"), true); await equipe();
  const n = navegador(), r = await entrar(n); assert.deepEqual(r.corpo, { duasEtapas: true }); assert.equal((await conferir(n, codigoPara(EQ))).corpo.tipo, "equipe");
  const m = navegador(), a = await entrar(m, EQ, SENHA, { tipo: "autonomo" }); assert.deepEqual([a.status, a.corpo.tipo], [200, "autonomo"]);
  assert.equal((await m.get(PAINEL)).status, 401);
  await M.Conta.update({ senhaHash: await guardarSenha("outra-senha-9") }, { where: { email: EQ, tipo: "equipe" } });
  assert.equal((await entrar(navegador())).corpo.tipo, "autonomo", "com senhas diferentes, a senha escolhe");
});
test("o cadastro não cria equipe nem conta que o e-mail é dela", async () => {
  await equipe(); const corpo = (email, tipo = "autonomo") => ({ tipo, email, senha: SENHA, cpf: CPF, aceite: VERSAO_LEGAL });
  assert.equal((await navegador().post("/v1/acesso/cadastro", corpo("x@exemplo.com", "equipe"))).status, 400);
  const [a, b] = [await navegador().post("/v1/acesso/cadastro", corpo(EQ)), await navegador().post("/v1/acesso/cadastro", corpo(NADA))]; assert.deepEqual(visto(a), visto(b));
  assert.equal(await M.Conta.count({ where: { tipo: "equipe" } }), 1);
});
test("sessão da equipe: vence parada, tem teto de 7 dias, e a regra muda o prazo", async () => {
  await equipe(); await contaNova(); const { n } = await dentro(); const s = await M.Sessao.findOne({ where: { tipo: "equipe" } });
  adiantar(11 * HORA); assert.equal((await n.get(PAINEL)).status, 200); assert.equal((await sessoesQueValem([s.id])).size, 1);
  adiantar(13 * HORA); assert.equal((await n.get(PAINEL)).status, 401); assert.equal((await sessoesQueValem([s.id])).size, 0);
  const { n: m } = await dentro(); let horas = 0; while ((await m.get(PAINEL)).status === 200 && horas < 400) { adiantar(6 * HORA); horas += 6; } assert.equal(horas, 168);
  const { n: k } = await dentro(); const dona = await M.Conta.findOne({ where: { email: EQ } }); await dona.update({ donoEquipe: true });
  await assert.rejects(publicarRegras(dona, { valores: { SESSAO_EQUIPE_H: 2 }, motivo: "teste" }), /digite a sua senha/); await publicarRegras(dona, { valores: { SESSAO_EQUIPE_H: 2 }, motivo: "teste", senha: SENHA }); adiantar(3 * HORA); assert.equal((await k.get(PAINEL)).status, 401);
  for (const [v, ok] of [[0, false], [73, false], [72, true]]) assert.equal((await import("../../src/features/equipe-apoio/equipe-regras.constants.js")).REGRAS.safeParse({ SESSAO_EQUIPE_H: v }).success, ok);
});
test("o cookie da equipe dura menos que o das outras áreas", async () => {
  await equipe(); const { r } = await dentro(); const { r: a } = await contaNova(); const dura = (x, nome) => Number(x.cabecalhos.getSetCookie().find((c) => c.startsWith(nome)).match(/Max-Age=(\d+)/)[1]) / 86400;
  assert.deepEqual([dura(r, "ponto_equipe"), dura(a, "ponto_autonomo")], [7, 90]); assert.match(r.cabecalhos.getSetCookie().find((c) => c.startsWith("ponto_equipe")), /HttpOnly; SameSite=Lax/);
});
test("sessão de uma área não serve na outra, nem se a conta mudar de papel", async () => {
  await equipe(); const { n: ana, r } = await contaNova(); const { n } = await dentro(); const daAna = ana.cookies.get("ponto_autonomo"), daEquipe = n.cookies.get("ponto_equipe");
  const com = (nome, valor) => { const x = navegador(); x.cookies.set(nome, valor); return x; }, bearer = (t) => navegador({ authorization: `Bearer ${t}` });
  assert.equal(r.status, 200); assert.equal((await com("ponto_equipe", daAna).get(PAINEL)).status, 401); assert.equal((await bearer(daAna).get(PAINEL)).status, 401);
  assert.equal((await com("ponto_autonomo", daEquipe).get("/v1/acesso/eu")).status, 401); assert.equal((await bearer(daEquipe).get("/v1/autonomo/base")).status, 401);
  await M.Conta.update({ tipo: "equipe" }, { where: { email: ANA } });
  for (const x of [com("ponto_equipe", daAna), bearer(daAna)]) assert.equal((await x.get(PAINEL)).status, 401, "sessão aberta sem código não vira do painel");
  await M.Conta.update({ tipo: "gestor" }, { where: { email: EQ } }); assert.equal((await n.get(PAINEL)).status, 401);
});
test("equipe desativada não usa o painel", async () => {
  const c = await equipe(); const { n } = await dentro(); await c.update({ situacao: "desativada" }); assert.equal((await n.get(PAINEL)).status, 403);
  // Nem entra de novo: com a senha certa, a resposta é a de quem não existe.
  adiantar(MIN); const r = await entrar(navegador()), x = await entrar(navegador(), NADA); assert.deepEqual([r.status, r.corpo], [401, x.corpo]);
  await c.update({ excluidaEm: new Date() }); assert.equal((await n.get("/v1/acesso/eu")).status, 401); assert.equal((await entrar(navegador())).status, 401);
});
test("sair e encerrar as outras derrubam a sessão da equipe", async () => {
  await equipe(); const { n } = await dentro(); adiantar(MIN); const { n: m } = await dentro();
  const { itens } = (await n.get("/v1/conta/sessoes")).corpo; assert.equal(itens.length, 2);
  assert.ok((await n.delete("/v1/conta/sessoes")).status < 300); assert.equal((await m.get(PAINEL)).status, 401);
  assert.equal((await n.post("/v1/acesso/sair")).status, 204); assert.equal((await n.get(PAINEL)).status, 401);
});
test("a auditoria guarda entrada e falha, sem senha nem código, e o aviso por e-mail não desliga", async () => {
  await equipe({ preferencias: { novoAcesso: false } }); const n = navegador(); await entrar(n, EQ, "errada-123"); await entrar(n); const code = codigoPara(EQ); await conferir(n, errado(code)); await conferir(n, code); await n.post("/v1/acesso/sair");
  assert.deepEqual(await acoes(), ["acesso.falhou", "acesso.falhou", "acesso.entrar", "acesso.sair"]);
  const tudo = JSON.stringify((await M.Auditoria.findAll({ raw: true })).map((a) => a.detalhe)); for (const v of [SENHA, "errada-123", code, errado(code)]) assert.ok(!tudo.includes(v));
  assert.ok(enviados.some((e) => e.para === EQ && e.assunto === "Novo acesso à sua conta"));
  for (let i = 0; i < 14; i++) await entrar(navegador(), EQ, "errada-123"); assert.equal((await acoes()).filter((a) => a === "acesso.limite").length, 1);
  await limpar(); await contaNova(); await entrar(navegador(), ANA, "errada-123"); assert.equal((await acoes()).some((a) => /^acesso\.(entrar|falhou)/.test(a)), false, "só a equipe");
});
test("passkey: a da equipe entra pelo login comum, e falha não conta de quem ela é", async () => {
  const BIO = "/v1/acesso/biometria", LIGAR = "/v1/conta/biometria", com = async (a, extra = {}, muda = (r) => r) => { const n = navegador(), o = (await n.post(`${BIO}/opcoes`)).corpo; return { n, r: await n.post(BIO, { desafio: o.desafio, resposta: muda(a.usar(o.opcoes)), ...extra }) }; };
  const ligar = async (n) => { const a = aparelhoFalso(), o = (await n.post(`${LIGAR}/opcoes`, {})).corpo; assert.equal((await n.post(LIGAR, { desafio: o.desafio, resposta: a.criar(o.opcoes) })).status, 201); return a; };
  await equipe(); const { n: dela } = await dentro(), daEquipe = await ligar(dela), daAna = await ligar((await contaNova()).n);
  const certo = await com(daEquipe); assert.deepEqual([certo.r.status, certo.r.corpo.tipo, certo.r.corpo.destino], [200, "equipe", "area"]); assert.equal((await certo.n.get(PAINEL)).status, 200);
  assert.equal((await com(daEquipe, { tipo: "equipe" })).r.status, 200); assert.equal((await com(daAna)).r.corpo.tipo, "autonomo");
  const falsa = aparelhoFalso(), trocar = (a) => (r) => ({ ...r, id: a.id, rawId: a.id }), ruim = async (a) => visto((await com(falsa, {}, trocar(a))).r);
  assert.deepEqual(await ruim(daEquipe), await ruim(daAna)); assert.equal((await ruim(daEquipe))[0], 401);
  for (const tipo of ["autonomo", "empresa"]) assert.deepEqual(visto((await com(daEquipe, { tipo })).r), await ruim(daAna), "em outra área, igual a uma passkey que não confere");
  assert.equal((await com(falsa)).r.corpo.error, "chave-removida"); assert.ok((await M.Auditoria.findAll({ where: { acao: "acesso.falhou" } })).every((x) => x.detalhe.etapa === "chave"));
});
/** O limite por endereço é outro, e todos os testes saem do mesmo. */
const limparIp = () => M.sequelize.query("DELETE FROM limites WHERE chave LIKE 'acesso:%'");
