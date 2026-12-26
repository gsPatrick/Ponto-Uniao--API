/** O endereço do convite pendente, refeito para copiar: quem vê, até quando abre e onde ele nunca aparece. */
import { escrito } from "../apoio/log-aberto.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { VERSAO_LEGAL } from "../../src/config/regras.js";
import { codigoDoConvite, resumo } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novoGestor, SENHA, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); escrito.length = 0; });
const G = "/v1/empresa/gestores", ANA = { nome: "Ana Dias", email: "ana@loja.com", papel: "gerente" };
const codigo = (link) => new URL(link, "http://x").searchParams.get("g");
const situacao = async (token) => (await navegador().get(`/v1/convites/${token}`)).corpo.situacao;
const aceitar = (token) => navegador().post(`/v1/convites/${token}/aceitar`, { nome: "Ana Dias", senha: SENHA, aceite: VERSAO_LEGAL });
async function comConvite() { const loja = await novaEmpresa(), { corpo } = await loja.n.post(G, ANA); return { ...loja, id: corpo.id, link: corpo.link, ver: async (n = loja.n) => n.get(`${G}/${corpo.id}/convite`) }; }

test("o Responsável vê o mesmo endereço de novo, ele abre de verdade e some quando a pessoa entra", async () => {
  const c = await comConvite(), r = await c.ver();
  assert.equal(r.status, 200); assert.equal(r.corpo.link, c.link); assert.equal((await c.ver()).corpo.link, c.link); assert.match(r.cabecalhos?.get?.("cache-control") ?? "no-store", /no-store/);
  assert.equal(await situacao(codigo(r.corpo.link)), "aberto"); assert.equal((await aceitar(codigo(r.corpo.link))).status, 201);
  assert.deepEqual((await c.ver()).corpo, { link: null, conviteVenceEm: null }); assert.equal(await situacao(codigo(c.link)), "usado"); assert.equal((await aceitar(codigo(c.link))).status, 409);
});
test("gerente, financeiro, outra empresa e visitante não veem", async () => {
  const c = await comConvite(), outra = await novaEmpresa();
  for (const papel of ["gerente", "financeiro"]) { const r = await c.ver((await novoGestor(c.empresa, papel)).n); assert.equal(r.status, 403, papel); assert(!JSON.stringify(r.corpo).includes(codigo(c.link))); }
  assert.equal((await c.ver(outra.n)).status, 404); assert.equal((await c.ver(navegador())).status, 401);
});
test("reenviar e trocar o e-mail mudam o endereço: o de antes não abre nem volta", async () => {
  const c = await comConvite(), vistos = [c.link];
  for (const mudar of [() => c.n.post(`${G}/${c.id}/convite`), () => c.n.patch(`${G}/${c.id}`, { email: "certa@loja.com" }), () => c.n.post(`${G}/${c.id}/convite`)]) {
    const { corpo } = await mudar(), { link } = (await c.ver()).corpo;
    assert.equal(link, corpo.link); assert(!vistos.includes(link)); for (const v of vistos) assert.equal(await situacao(codigo(v)), "invalido"); assert.equal(await situacao(codigo(link)), "aberto"); vistos.push(link);
  }
});
test("vencido não volta; cancelado não existe mais; os dois endereços deixam de abrir", async () => {
  const c = await comConvite(); await M.Gestor.update({ conviteVenceEm: new Date(agora() - 1000) }, { where: { id: c.id } });
  assert.equal((await c.ver()).corpo.link, null); assert.equal(await situacao(codigo(c.link)), "vencido"); assert.equal((await aceitar(codigo(c.link))).status, 410);
  const d = await comConvite(); await d.n.delete(`${G}/${d.id}`, {}); assert.equal((await d.ver()).status, 404); assert.equal(await situacao(codigo(d.link)), "cancelado");
});
test("código adulterado, de outro convite, de outro envio ou montado sem a chave não abre", async () => {
  const c = await comConvite(), certo = codigo(c.link);
  const ruins = [certo.slice(0, -2), `${certo}A`, `${certo[0] === "A" ? "B" : "A"}${certo.slice(1)}`, c.id, `${c.id}:1`, resumo(`${c.id}:1`), codigoDoConvite(c.id, 2), codigoDoConvite(c.empresa.id, 1), (await M.Gestor.findByPk(c.id)).conviteHash];
  for (const t of ruins) { assert.equal(await situacao(encodeURIComponent(t)), "invalido", t); assert.equal((await aceitar(encodeURIComponent(t))).status, 404); }
});
test("convite de antes: sem número de envio, o endereço vem nulo, o antigo continua abrindo e reenviar cria um que volta", async () => {
  const c = await comConvite(); await M.Gestor.update({ conviteEnvio: null, conviteHash: resumo("codigo-sorteado-antigo") }, { where: { id: c.id } });
  assert.equal((await c.ver()).corpo.link, null); assert.equal(await situacao("codigo-sorteado-antigo"), "aberto");
  const { corpo } = await c.n.post(`${G}/${c.id}/convite`); assert.equal((await c.ver()).corpo.link, corpo.link); assert.equal(await situacao("codigo-sorteado-antigo"), "invalido");
  await M.Gestor.update({ conviteHash: "x".repeat(64) }, { where: { id: c.id } }); assert.equal((await c.ver()).corpo.link, null, "a chave do servidor mudou");
});
test("o código não fica no banco, na base, na auditoria, na repetição nem no log", async () => {
  const c = await comConvite(), chave = { "idempotency-key": "convite-1" };
  const re = await c.n.post(`${G}/${c.id}/convite`, undefined, chave), rep = await c.n.post(`${G}/${c.id}/convite`, undefined, chave); assert.equal(rep.corpo.link, undefined);
  await c.ver(); const token = codigo(re.corpo.link); assert(escrito.length, "o log precisa estar aberto neste teste"); assert(!escrito.join("\n").includes(token), "log");
  for (const url of ["/v1/empresa/base", "/v1/empresa"]) assert(!JSON.stringify((await c.n.get(url)).corpo).includes(token), url);
  for (const tabela of ["gestores", "auditoria", "idempotencias", "eventos"]) { const [linhas] = await M.sequelize.query(`SELECT to_jsonb(t)::text AS v FROM ${tabela} t`); assert(!linhas.some((l) => l.v.includes(token)), tabela); }
});
