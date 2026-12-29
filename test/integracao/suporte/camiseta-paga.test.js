/** 29/12/2026, pedido do cliente: a camiseta é paga. A pessoa manda o comprovante, e o pedido só anda depois que a equipe confere. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { FOTO, PDF } from "../../apoio/anexos.js";
import { publicarRegras } from "../../../src/features/regras/regras-publicar.service.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { SENHA, descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const URL = "/v1/autonomo/camiseta", P = { tamanho: "M", modo: "retirada" }, CASA = { ...P, modo: "entrega" };
const nova = () => novoAutonomo({ camisetaEm: null, endereco: "Rua Exemplo, 1" });
const anexar = async (a, conteudo = PDF) => { const e = await a.n.post(`${URL}/comprovante`); if (e.status >= 400) return e; const r = await a.n.put(e.corpo.enviarPara, conteudo); return r.status >= 400 ? r : e.corpo.id; };
const pedir = async (a, corpo = P, conteudo) => { const comprovante = await anexar(a, conteudo); return typeof comprovante === "string" ? a.n.post(URL, { ...corpo, comprovante }) : comprovante; };
const naFila = async (e, estado = "pagamento") => (await e.n.get(`/v1/equipe/camisetas?estado=${estado}`)).corpo.itens;
const mudar = (e, id, corpo) => e.n.patch(`/v1/equipe/camisetas/${id}`, corpo);

test("sem comprovante não pede; com ele, espera a equipe conferir o Pix", async () => {
  const a = await nova(), e = await novaEquipe();
  assert.deepEqual([(await a.n.post(URL, P)).corpo.error, await M.Camiseta.count()], ["falta-comprovante", 0]);
  const r = await pedir(a), c = r.corpo.camiseta; assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.deepEqual([c.estado, c.valor, c.entrega, c.total, c.prazo], ["pagamento", 49.99, 0, 49.99, [10, 15]]);
  const [x] = await naFila(e); assert.deepEqual([x.de.id, x.total], [a.conta.id, 49.99]);
  const arquivo = await e.n.get(x.comprovante); assert.equal(arquivo.status, 200, "a equipe abre o comprovante");
  assert.equal((await mudar(e, x.id, { estado: "separada" })).corpo.error, "etapa", "não separa antes de conferir");
  assert.equal((await mudar(e, x.id, { estado: "pedida" })).status, 200); assert.equal((await M.Autonomo.findByPk(a.conta.id)).camisetaEm, null, "pagar não é receber");
  for (const estado of ["separada", "pronta", "entregue"]) assert.equal((await mudar(e, x.id, { estado })).status, 200, estado);
  assert.ok((await M.Autonomo.findByPk(a.conta.id)).camisetaEm);
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, chave: `camiseta:${x.id}:pedida` } }), 1, "a pessoa é avisada");
});
test("Pix não encontrado: lê o motivo e manda outro comprovante", async () => {
  const a = await nova(), e = await novaEquipe(); await pedir(a); const [x] = await naFila(e);
  assert.equal((await mudar(e, x.id, { estado: "recusada" })).status, 400, "sem motivo não vai");
  assert.equal((await mudar(e, x.id, { estado: "recusada", motivo: "O Pix não chegou na conta" })).status, 200);
  const c = (await a.n.get(URL)).corpo.camiseta; assert.deepEqual([c.estado, c.motivo], ["recusada", "O Pix não chegou na conta"]);
  assert.equal((await pedir(a, P, FOTO)).status, 201, "foto também vale"); assert.equal((await naFila(e)).length, 1);
});
test("em conferência: não pede de novo, não troca o comprovante, não cancela e não some com a foto", async () => {
  const a = await nova(), e = await novaEquipe(); await pedir(a);
  assert.equal((await anexar(a)).status, 409); assert.equal((await a.n.delete(URL)).corpo.error, "ja-paga");
  const foto = async () => { const f = await a.n.post(`${URL}/foto`); await a.n.put(f.corpo.enviarPara, FOTO); return a.n.post(`${URL}/foto/confirmar`, { arquivo: f.corpo.id }); };
  assert.equal((await foto()).corpo.error, "ja-pedida"); await mudar(e, (await naFila(e))[0].id, { estado: "pedida" });
  assert.equal((await foto()).corpo.error, "ja-pedida", "o pedido pago não some"); assert.equal((await a.n.delete(URL)).corpo.error, "ja-paga");
});
test("dois toques viram um pedido só, e o comprovante de outra pessoa não vale nem abre", async () => {
  const a = await nova(), b = await nova(), id = await anexar(a), corpo = { ...P, comprovante: id };
  assert.equal((await b.n.post(URL, corpo)).corpo.error, "falta-comprovante"); assert.equal((await b.n.get(`/v1/arquivos/${id}/conteudo`)).status, 404);
  assert.deepEqual((await Promise.all([a.n.post(URL, corpo), a.n.post(URL, corpo)])).map((r) => r.status).sort(), [201, 409]);
});
test("a entrega soma só para receber em casa, e a regra nova não muda o pedido feito", async () => {
  await trocarRegras({ CAMISETA_ENTREGA: 12.5 }); const a = await nova(), b = await nova();
  assert.equal((await pedir(a, CASA)).corpo.camiseta.total, 62.49); assert.equal((await pedir(b)).corpo.camiseta.total, 49.99);
  await trocarRegras({ CAMISETA_VALOR: 60, CAMISETA_PRAZO_DE: 3, CAMISETA_PRAZO_ATE: 5 });
  const c = (await a.n.get(URL)).corpo.camiseta; assert.deepEqual([c.total, c.prazo], [62.49, [10, 15]]);
  assert.deepEqual((await pedir(await nova())).corpo.camiseta.prazo, [3, 5]);
});
test("quem pagou com a tela aberta antes da troca envia aquele valor; um valor inventado não passa", async () => {
  await trocarRegras({ CAMISETA_VALOR: 60 }); const a = await nova(), b = await nova();
  assert.equal((await pedir(a, { ...P, total: 10 })).corpo.error, "valor-mudou"); assert.equal((await pedir(a, { ...P, total: 49.99 })).corpo.camiseta.total, 49.99);
  assert.equal((await pedir(b, { ...P, total: 60 })).corpo.camiseta.total, 60);
});
test("com valor 0, pede sem pagar e ainda cancela", async () => {
  await trocarRegras({ CAMISETA_VALOR: 0, CAMISETA_ENTREGA: 9 }); const a = await nova(), r = await a.n.post(URL, CASA);
  assert.deepEqual([r.status, r.corpo.camiseta.estado, "total" in r.corpo.camiseta], [201, "pedida", false]); assert.equal((await a.n.delete(URL)).status, 204);
});
test("a pessoa vê para onde mandar o Pix; sem dados no painel, vem vazio", async () => {
  const a = await nova(); assert.equal((await a.n.get(URL)).corpo.pix, null);
  const e = await novaEquipe(); await e.conta.update({ senhaHash: await guardarSenha(SENHA) });
  await publicarRegras(e.conta, { motivo: "x", senha: SENHA, valores: { RECEBER: { tipo: "email", chave: "pix@exemplo.com.br", titular: "Ponto União" } } });
  assert.equal((await a.n.get(URL)).corpo.pix.chave, "pix@exemplo.com.br"); assert.match(JSON.stringify((await a.n.get("/v1/autonomo/base")).corpo), /"camisetaPix":\{[^}]*pix@exemplo\.com\.br/);
});
