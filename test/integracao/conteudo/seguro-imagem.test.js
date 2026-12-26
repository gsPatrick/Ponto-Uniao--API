/** A imagem do seguro: só a equipe envia, o tipo é o de verdade, a localização some, e quem lê o seguro só abre a que foi publicada. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { limpar as limpeza } from "../../../src/features/tarefas/limpeza.service.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { PDF } from "../../apoio/anexos.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novoAutonomo, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const E = "/v1/equipe/seguro/imagem", DIA = 864e5;
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo).slice(0, 300)); return r.corpo; };
const comLugar = (cor) => sharp({ create: { width: 60, height: 40, channels: 3, background: cor } }).withExif({ IFD0: { Copyright: "marca-escondida" }, IFD3: { GPSLatitude: "29/1 41/1 0/1", GPSLatitudeRef: "S" } }).jpeg().toBuffer();
const enviar = async (n, cor = "red") => { const e = ok(await n.post(E, {}), 201); ok(await n.put(e.enviarPara, await comLugar(cor))); return e.id; };
const publicar = (n, imagem) => trocarConteudo(n, "seguro", (v) => ({ ...v, imagem }));

test("enviar e salvar: aparece para o trabalhador e para a empresa, sem a localização, com versão e auditoria", async () => {
  const { n, conta } = await novaEquipe(), p = await novoAutonomo(), loja = await novaEmpresa();
  assert.equal((await comLugar("red")).includes("marca-escondida"), true, "a foto de teste leva o que precisa sumir");
  const id = await enviar(n), daPessoa = `/v1/seguro/imagem/autonomo/${id}`;
  assert.equal((await p.n.get(daPessoa)).status, 404, "antes de salvar, ninguém de fora abre"); assert.equal((await n.get(`${E}/${id}`)).status, 200);
  ok(await publicar(n, id)); assert.equal(ok(await p.n.get("/v1/seguro")).imagem, id); assert.equal(ok(await navegador().get("/v1/config")).seguro.imagem, id);
  assert.equal((await p.n.get(daPessoa)).status, 200); assert.equal((await loja.n.get(`/v1/seguro/imagem/empresa/${id}`)).status, 200);
  const { conteudo } = await (await import("../../../src/features/seguro/seguro-imagem.service.js")).abrir(id), dela = await sharp(conteudo).metadata(); assert.deepEqual([dela.format, dela.exif], ["jpeg", undefined]); assert.ok(!conteudo.includes("marca-escondida"));
  const a = await M.Auditoria.findOne({ where: { acao: "conteudo.trocar", alvo: "seguro" } }); assert.equal(a.contaId, conta.id); assert.deepEqual(a.detalhe.mudancas, ["imagem"]);
});
test("só a equipe envia, e quem não entrou não abre", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo(), loja = await novaEmpresa(), id = await enviar(n); ok(await publicar(n, id));
  for (const x of [p.n, loja.n, navegador()]) { assert.ok([401, 403].includes((await x.post(E, {})).status)); assert.ok([401, 403].includes((await x.get(`${E}/${id}`)).status)); }
  for (const area of ["autonomo", "empresa"]) assert.equal((await navegador().get(`/v1/seguro/imagem/${area}/${id}`)).status, 401);
  assert.equal((await p.n.get(`/v1/arquivos/${id}/conteudo`)).status, 404); assert.equal((await n.get(`/v1/arquivos/${id}/conteudo`)).status, 404, "uma rota só");
});
test("PDF, arquivo disfarçado e mais de 5 MB são recusados; código que não é de uma imagem do seguro não salva", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo();
  for (const [corpo, status] of [[PDF, 400], [Buffer.from("<svg onload=alert(1)>"), 400], [Buffer.alloc(5 * 1024 * 1024 + 1, 1), 413]]) { const e = ok(await n.post(E, {}), 201); assert.equal(e.maximoMb, 5); assert.equal((await n.put(e.enviarPara, corpo)).status, status); const r = await publicar(n, e.id); assert.deepEqual([r.status, r.corpo.campo], [400, "imagem"], "não chegou"); }
  const alheio = await M.Arquivo.create({ contaId: p.conta.id, papel: "selfie", mime: "image/jpeg", situacao: "pronto" });
  assert.equal((await publicar(n, alheio.id)).status, 400); assert.equal((await publicar(n, "https://exemplo.com/a.jpg")).status, 400); assert.equal((await n.get(`${E}/${alheio.id}`)).status, 404);
});
test("trocar guarda a de antes, para a versão poder voltar; a limpeza só tira a que ninguém salvou", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo(), um = await enviar(n), dois = await enviar(n, "blue"), sobra = await enviar(n, "green");
  const antes = ok(await publicar(n, um)); ok(await publicar(n, dois)); ok(await publicar(n, "")); assert.equal(ok(await p.n.get("/v1/seguro")).imagem, "");
  adiantar(2 * DIA); await limpeza();
  assert.deepEqual((await M.Arquivo.findAll({ where: { id: [um, dois, sobra] } })).map((a) => a.id).toSorted(), [um, dois].toSorted());
  const agora = await (await novaEquipe()).n.get("/v1/equipe/conteudos/seguro"), dono = await novaEquipe();
  ok(await dono.n.post("/v1/equipe/conteudos/seguro/voltar", { versao: antes.versao, base: agora.corpo.versao, motivo: "voltar a imagem" }));
  const q = await novoAutonomo(); assert.equal(ok(await q.n.get("/v1/seguro")).imagem, um); assert.equal((await q.n.get(`/v1/seguro/imagem/autonomo/${um}`)).status, 200);
});
