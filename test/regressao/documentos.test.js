/** Erros de documentos que já aconteceram e não podem voltar. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const FOTO = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#0a7" } }).jpeg().toBuffer();
const so = async (n, tipo) => { const e = (await n.post(`/v1/documentos/${tipo}`, { trocar: true })).corpo; assert.equal((await n.put(e.enviarPara, FOTO)).status, 200); return e.id; };

// 25/12/2026: o arquivo aprovado era apagado assim que o novo chegava, antes de a pessoa confirmar o envio.
test("enviar outro arquivo e desistir antes de confirmar não apaga o aprovado", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()], id = await so(p.n, "endereco");
  await p.n.post("/v1/documentos/endereco/confirmar", { arquivo: id, trocar: true });
  const [d] = (await equipe.n.get("/v1/equipe/documentos")).corpo.itens; await equipe.n.post(`/v1/equipe/documentos/${d.id}/decisao`, { decisao: "aprovar" });
  await so(p.n, "endereco");
  assert.equal((await M.Documento.findByPk(d.id)).arquivoId, id); assert.equal((await p.n.get("/v1/documentos/endereco/arquivo")).status, 200);
});
// 25/12/2026: a selfie nova tomava o lugar da aprovada no cadastro sem passar pela equipe, porque os dois envios usavam o mesmo papel.
test("selfie nova sem confirmar não vale no lugar da aprovada", async () => {
  const p = await novoAutonomo(), velha = await M.Arquivo.create({ contaId: p.conta.id, papel: "selfie", mime: "image/jpeg", tamanho: 9, situacao: "pronto" });
  await so(p.n, "selfie");
  const prontos = await M.Arquivo.findAll({ where: { contaId: p.conta.id, papel: "selfie", situacao: "pronto" } });
  assert.deepEqual(prontos.map((a) => a.id), [velha.id]);
});
