/** Quem abre e o que entra. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novoAutonomo, novoGestor, subir } from "../apoio/index.js";
import { anexar, FOTO, MB, PDF, PEDIDO } from "../apoio/anexos.js";

before(subir); after(descer); beforeEach(limpar);
const enviar = async (n, conteudo, nome = "a.jpg") => n.put((await n.post("/v1/suporte/anexos", { nome })).corpo.enviarPara, conteudo);
const pdfDe = (n) => Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(n - 9)]);

test("só abre quem vê a conversa; para os outros, o anexo não existe", async () => {
  const [p, outro, loja, outraLoja, equipe] = [await novoAutonomo(), await novoAutonomo(), await novaEmpresa({ unidades: ["Centro", "Sul"] }), await novaEmpresa(), await novaEquipe()]; const gerente = await novoGestor(loja.empresa, "gerente", loja.unidades[0].id);
  const [meu, daLoja, solto] = [await anexar(p.n), await anexar(loja.n), await anexar(p.n)]; await p.n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [meu] }); await loja.n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [daLoja] });
  const ver = async (n, id) => (await n.get(`/v1/suporte/anexos/${id}`)).status; const igual = (await outro.n.get("/v1/suporte/anexos/00000000-0000-4000-8000-000000000000")).corpo;
  assert.deepEqual([await ver(p.n, meu), await ver(loja.n, daLoja), await ver(gerente.n, daLoja), await ver(p.n, solto)], [200, 200, 200, 200]);
  for (const [n, id] of [[outro.n, meu], [loja.n, meu], [outraLoja.n, daLoja], [p.n, daLoja], [outro.n, solto]]) { const r = await n.get(`/v1/suporte/anexos/${id}`); assert.equal(r.status, 404); assert.deepEqual(r.corpo, igual); assert.equal((await n.delete(`/v1/suporte/anexos/${id}`)).status, 404); assert.equal((await n.get(`/v1/arquivos/${id}/conteudo`)).status, 404); }
  for (const id of [meu, daLoja]) { assert.equal((await navegador().get(`/v1/suporte/anexos/${id}`)).status, 401); assert.equal((await p.n.get(`/v1/equipe/anexos/${id}`)).status, 401); assert.equal((await equipe.n.get(`/v1/equipe/anexos/${id}`)).status, 200); }
  assert.equal((await equipe.n.get(`/v1/equipe/anexos/${solto}`)).status, 404, "a equipe não vê o que a pessoa ainda não enviou");
});
test("anexo de outra pessoa não entra na minha mensagem nem recebe conteúdo meu", async () => {
  const [p, outro] = [await novoAutonomo(), await novoAutonomo()]; const dele = await anexar(outro.n); assert.equal((await p.n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [dele] })).status, 422);
  const lugar = (await outro.n.post("/v1/suporte/anexos", { nome: "a.jpg" })).corpo; assert.equal((await p.n.put(lugar.enviarPara, FOTO)).status, 404);
});
test("quem saiu da empresa perde os anexos da conversa, até os que enviou", async () => {
  const loja = await novaEmpresa(); const g = await novoGestor(loja.empresa, "gerente"); const id = await anexar(g.n); await g.n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [id] }); await g.gestor.update({ removidoEm: new Date() });
  assert.equal((await g.n.get(`/v1/suporte/anexos/${id}`)).status, 403); assert.equal((await g.n.get(`/v1/arquivos/${id}/conteudo`)).status, 404); assert.equal((await loja.n.get(`/v1/suporte/anexos/${id}`)).status, 200);
});
test("tipo disfarçado não entra: vale o conteúdo, e não o nome nem o cabeçalho", async () => {
  const { n } = await novoAutonomo(); const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), randomBytes(500)]);
  const gif = await sharp({ create: { width: 9, height: 9, channels: 3, background: "red" } }).gif().toBuffer();
  const ruins = { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>alert(1)</script></svg>', html: "<!doctype html><script>alert(1)</script>", exe: "MZ\u0090\u0000", zip: "PK\u0003\u0004", "pdf fora do começo": "<script>1</script>%PDF-1.4", vazio: "" };
  for (const [nome, c] of [...Object.entries(ruins).map(([k, v]) => [k, Buffer.from(v, "latin1")]), ["heic", heic], ["gif", gif], ["foto cortada", FOTO.subarray(0, 400)]]) { const r = await enviar(n, c, "foto.jpg"); assert.deepEqual([r.status, r.corpo.error], [400, "arquivo"], nome); if (nome === "heic") assert.match(r.corpo.message, /HEIC/); }
  assert.equal(await M.Arquivo.count({ where: { situacao: "pronto" } }), 0);
  // PNG e WEBP valem, e uma foto com o nome .pdf volta como foto.
  for (const f of ["png", "webp"]) assert.equal((await enviar(n, await sharp(FOTO).toFormat(f).toBuffer(), "conta.pdf")).corpo.tipo, "image/jpeg");
});
test("a foto perde a localização", async () => {
  const { n } = await novoAutonomo(); assert((await sharp(FOTO).metadata()).exif, "a de entrada tem"); const { corpo } = await n.get(`/v1/suporte/anexos/${await anexar(n)}`); const m = await sharp(corpo).metadata(); assert.equal(m.exif, undefined); assert(!corpo.includes("Celular"));
});
test("PDF com script e página escondida: baixa, e nada roda", async () => {
  const { n } = await novoAutonomo(); const ruim = Buffer.from("%PDF-1.4\n1 0 obj<</OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n<html><script>alert(document.cookie)</script></html>\n%%EOF"); const r = await n.get(`/v1/suporte/anexos/${await anexar(n, ruim, "conta.html")}`);
  const c = (k) => r.cabecalhos.get(k); assert.equal(c("content-type"), "application/pdf"); assert.equal(c("x-content-type-options"), "nosniff"); assert.match(c("content-disposition"), /^attachment; filename="conta\.html\.pdf"/); assert.match(c("content-security-policy"), /sandbox.*default-src 'none'/); assert.equal(c("cache-control"), "private, no-store");
});
test("nome malicioso não vira cabeçalho, caminho nem página", async () => {
  const { n } = await novoAutonomo(); const id = await anexar(n, PDF, '../../x"\r\nSet-Cookie: a=b\r\n\r\n<script>.pdf'); const r = await n.get(`/v1/suporte/anexos/${id}`); assert.equal(r.status, 200); assert.equal(r.cabecalhos.get("set-cookie"), null);
  const { nome } = (await n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [id] })).corpo.anexos[0]; assert.doesNotMatch(nome, /[<>"/\\\r\n]/); for (const ruim of ["", "x".repeat(256), 7, null]) assert.equal((await n.post("/v1/suporte/anexos", { nome: ruim })).status, 400);
});
test("5 MB exatos passam, um byte a mais não; documento continua com 10 MB", async () => {
  const { n, conta } = await novoAutonomo(); assert.equal((await n.post("/v1/suporte/anexos", { nome: "a.pdf" })).corpo.maximoMb, 5); const certo = await enviar(n, pdfDe(5 * MB), "a.pdf"); assert.deepEqual([certo.status, certo.corpo.tamanho], [200, 5 * MB]);
  const r = await enviar(n, pdfDe(5 * MB + 1), "a.pdf"); assert.deepEqual([r.status, r.corpo.error, r.corpo.message], [413, "grande-demais", "O arquivo passa de 5 MB. Escolha um menor."]);
  const { prepararEnvio } = await import("../../src/features/arquivos/arquivos.service.js"); const doc = await prepararEnvio(conta.id, "doc:endereco"); assert.equal(doc.maximoMb, 10); assert.equal((await n.put(doc.enviarPara, pdfDe(5 * MB + 1))).status, 200);
});
