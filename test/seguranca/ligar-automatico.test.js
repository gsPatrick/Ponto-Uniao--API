/** Ligar o automático pela porta da frente: cada falta recusa, só o dono liga, e voltar é sempre possível. */
import "../apoio/modo-manual.js";
import "../apoio/api-publica.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { regra } from "../../src/config/regras.js";
import { testar } from "../../src/features/gateway/credenciais.service.js";
import { faltaParaAtivar } from "../../src/features/gateway/falta-para-ativar.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { CHAVE, CLIENTE } from "../apoio/efi-falsa.js";
import { subirGateway, zerarGateway } from "../apoio/gateway.js";
import { SENHA, descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

const G = "/v1/equipe/gateway", REGRAS = "/v1/equipe/regras", MOTIVO = "Motivo escrito para o teste.", COMISSAO = "11222333000181";
let f, hash, dono, n;
before(async () => { await subir(); hash = await guardarSenha(SENHA); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); await zerarGateway(f); f.webhook = null; await M.sequelize.query("TRUNCATE credenciais_gateway CASCADE"); ({ conta: dono, n } = await comSenha()); });
async function comSenha(extra = { dono: true }) { const e = await novaEquipe(extra); await e.conta.update({ senhaHash: hash }); return e; }
/** O limite de senhas por 15 minutos tem o teste dele. Aqui, cada passo é de um dia. */
const descansar = () => M.sequelize.query("DELETE FROM limites");
const salvar = async (valores, quem = n, extra) => (await descansar(), quem.post(REGRAS, { base: await M.RegraVersao.max("versao"), valores, motivo: MOTIVO, senha: SENHA, ...extra }));
const ligar = (quem, extra) => salvar({ MODO_FINANCEIRO: "automatico" }, quem, extra), voltar = () => salvar({ MODO_FINANCEIRO: "manual" });
const ok = (r) => { assert(r.status < 300, JSON.stringify(r.corpo)); return r.corpo; };
const gravar = async (extra) => ok(await n.post(`${G}/credenciais`, { senha: SENHA, ambiente: "teste", ...CLIENTE, certificado: f.certs.p12, chavePix: CHAVE, reserva: 50, chaveComissao: COMISSAO, ...extra }));
const valendo = async (extra) => { await descansar(); const c = await gravar(extra); await testar(dono, c.id, { ciente: true }, "", f.opcoes); ok(await n.post(`${G}/credenciais/${c.id}/ativar`, { senha: SENHA, outraConta: true })); return c; };
const chegouAviso = async () => assert.equal((await navegador().post(new URL(f.webhook).pathname.replace(/^\/api/, ""), { evento: "teste_webhook" })).status, 200);
const parecer = async (quem, sim = true, extra) => (await descansar(), n.post(`${G}/pareceres`, { senha: SENHA, quem, ok: sim, dia: diaEm(agora()), nota: "Respondeu por escrito, no e-mail.", ...extra }));
const pareceres = async () => { for (const q of ["advogado", "contador", "gateway"]) ok(await parecer(q)); };
const itens = async () => (await faltaParaAtivar({ ...regra })).map((x) => x.id);
const pronto = async () => { const c = await valendo(); await chegouAviso(); await pareceres(); assert.deepEqual(await itens(), []); return c; };

test("do zero até ligar: a lista encurta a cada passo, e antes do último a regra não salva", async () => {
  const recusa = async (ids) => { assert.deepEqual(await itens(), ids); const r = await ligar(); assert.deepEqual([r.status, r.corpo.error, r.corpo.itens.map((x) => x.id)], [422, "falta-para-ativar", ids]); assert.equal(regra.MODO_FINANCEIRO, "manual"); assert.deepEqual((await n.get(G)).corpo.falta, r.corpo.falta); };
  await recusa(["credencial", "parecer"]); await valendo({ chaveComissao: undefined }); await recusa(["avisos", "comissao", "parecer"]);
  assert.match(f.webhook, /^https:\/\/api\.exemplo\.com\/api\/v1\/pagamentos\/aviso\//); await valendo(); await chegouAviso(); await recusa(["parecer"]); await pareceres();
  ok(await ligar()); assert.equal(regra.MODO_FINANCEIRO, "automatico"); const ver = (await n.get(G)).corpo; assert.deepEqual([ver.automatico, ver.falta], [true, []]); assert(enviados.some((e) => /modo automático foi ligado/.test(JSON.stringify(e))));
});
test("teste vencido, certificado vencido ou um não do advogado: recusa de novo", async () => {
  const c = await pronto(); await M.CredencialGateway.update({ testadaEm: new Date(+agora() - 25 * 36e5) }, { where: { id: c.id } }); assert.deepEqual(await itens(), ["teste"]); assert.equal((await ligar()).corpo.error, "falta-para-ativar");
  await testar(dono, c.id, { ciente: true }, "", f.opcoes); await parecer("advogado", false); assert.deepEqual(await itens(), ["parecer"]); assert.equal((await ligar()).status, 422); await parecer("advogado"); assert.deepEqual(await itens(), []);
  adiantar(366 * 864e5); assert((await itens()).includes("certificado"));
});
test("fatura e automático não andam juntos, em nenhuma ordem", async () => {
  await pronto(); const r = await salvar({ MODO_FINANCEIRO: "automatico", FATURA_LIGADA: true }); assert.deepEqual([r.status, r.corpo.itens?.map((x) => x.id)], [422, ["fatura"]], JSON.stringify(r.corpo));
  ok(await salvar({ MODO_FINANCEIRO: "automatico", FATURA_LIGADA: false })); assert.equal((await salvar({ FATURA_LIGADA: true })).corpo.error, "falta-para-ativar"); assert.equal(regra.FATURA_LIGADA, false);
});
test("só o dono, com a senha certa; a prévia recusa igual e não grava", async () => {
  await pronto(); const { n: comum } = await comSenha({}); assert.equal((await ligar(comum)).status, 403); assert.equal((await ligar(n, { senha: undefined })).corpo.error, "pede-senha"); assert.equal((await ligar(n, { senha: "errada-demais" })).corpo.error, "senha-incorreta"); assert.equal(regra.MODO_FINANCEIRO, "manual");
  for (const [m, u] of [["get", "/conferencia"], ["get", "/passagem"], ["post", "/passagem"], ["get", "/comissoes"], ["post", "/comissoes"], ["post", "/pareceres"]]) assert.equal((await comum[m](G + u, m === "post" ? {} : undefined)).status, 403, u);
  await parecer("contador", false); const antes = await M.RegraVersao.count(); assert.equal((await n.post(`${REGRAS}/previa`, { valores: { MODO_FINANCEIRO: "automatico" } })).corpo.error, "falta-para-ativar"); assert.equal(await M.RegraVersao.count(), antes);
});
test("voltar para o manual não pede nada além da senha e do motivo, mesmo com a Efí fora e o teste vencido", async () => {
  await pronto(); ok(await ligar()); await M.CredencialGateway.update({ testadaEm: new Date(0) }, { where: { situacao: "ativa" } }); f.defeito = () => "cair-antes"; ok(await voltar()); assert.equal(regra.MODO_FINANCEIRO, "manual"); assert(enviados.some((e) => /modo manual voltou/.test(JSON.stringify(e))));
});
test("ligado, outra regra continua salvando mesmo com o teste vencido", async () => {
  await pronto(); ok(await ligar()); await M.CredencialGateway.update({ testadaEm: new Date(0) }, { where: { situacao: "ativa" } }); ok(await salvar({ LIMITE_AVISO_PCT: 71 })); assert.equal(regra.MODO_FINANCEIRO, "automatico");
});
test("desligar a credencial que vale, com o automático ligado, pede confirmação", async () => {
  const c = await pronto(); ok(await ligar()); const u = `${G}/credenciais/${c.id}/desligar`, corpo = { senha: SENHA, motivo: MOTIVO }; const r = await n.post(u, corpo); assert.deepEqual([r.status, r.corpo.error], [409, "em-uso"]); assert.equal(ok(await n.post(u, { ...corpo, mesmoAssim: true })).situacao, "desligada");
});
test("ligar e desligar a credencial juntos, dez vezes: nunca fica automático sem ninguém ter confirmado", async () => {
  for (let i = 0; i < 10; i++) {
    const c = await valendo(); await chegouAviso(); await pareceres(); await Promise.all([ligar(), n.post(`${G}/credenciais/${c.id}/desligar`, { senha: SENHA, motivo: MOTIVO })]);
    const situacao = (await M.CredencialGateway.findByPk(c.id)).situacao; assert.notDeepEqual([regra.MODO_FINANCEIRO, situacao], ["automatico", "desligada"]); if (regra.MODO_FINANCEIRO === "automatico") ok(await voltar());
  }
});
test("o parecer pede dia, resposta e nota; dia no futuro não entra; o endereço secreto não aparece em lugar nenhum", async () => {
  const c = await valendo(); assert.equal((await parecer("advogado", true, { dia: somarDias(diaEm(agora()), 1) })).status, 400); assert.equal((await parecer("advogado", true, { nota: "ok" })).status, 400); assert.equal((await parecer("vizinho")).status, 400); ok(await parecer("advogado"));
  ok(await n.post(`${G}/credenciais/${c.id}/avisos`, { senha: SENHA })); const segredo = f.webhook.split("/").pop(); assert(segredo.length > 20); const tudo = JSON.stringify([(await n.get(G)).corpo, await M.Auditoria.findAll(), enviados]); assert(!tudo.includes(segredo)); assert(!tudo.includes(COMISSAO));
  f.defeito = (p) => (p.caminho.startsWith("/v2/webhook") ? { status: 400, nome: "webhook_invalido" } : null); assert.equal((await n.post(`${G}/credenciais/${c.id}/avisos`, { senha: SENHA })).status, 502);
});
