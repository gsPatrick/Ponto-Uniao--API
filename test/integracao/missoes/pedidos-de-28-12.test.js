/** 28/12/2026, pedidos do cliente: "já tenho a camiseta" com foto, camiseta para reservar, aviso de toda missão e as regras novas. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { FOTO, PDF } from "../../apoio/anexos.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";
import * as migracao from "../../../migrations/182-camiseta-por-foto.js";

before(subir); after(descer); beforeEach(limpar);
const URL = "/v1/autonomo/camiseta", semCamiseta = () => novoAutonomo({ camisetaEm: null });
const enviar = async (a, conteudo = FOTO) => {
  const e = await a.n.post(`${URL}/foto`); if (e.status >= 400) return e;
  const p = await a.n.put(e.corpo.enviarPara, conteudo); return p.status >= 400 ? p : a.n.post(`${URL}/foto/confirmar`, { arquivo: e.corpo.id });
};
const naFila = async (equipe) => (await equipe.n.get("/v1/equipe/camisetas?estado=analise")).corpo.itens;
const reservar = async (a) => { const { empresa, unidades } = await novaEmpresa(); const m = await novaMissao({ empresa, unidade: unidades[0], emHoras: 48 }); return a.n.post(`/v1/missoes/${m.id}/reserva`); };

test("sem a camiseta não reserva; com a foto aprovada pela equipe, reserva", async () => {
  const a = await semCamiseta(), equipe = await novaEquipe();
  let r = await reservar(a); assert.deepEqual([r.status, r.corpo.error], [422, "sem-camiseta"]);
  r = await enviar(a); assert.equal(r.status, 201, JSON.stringify(r.corpo)); { const c = r.corpo.camiseta ?? r.corpo; assert.deepEqual([c.modo, c.estado], ["foto", "analise"], JSON.stringify(r.corpo)); }
  assert.equal((await reservar(a)).corpo.error, "sem-camiseta", "em análise ainda não vale");
  const [c] = await naFila(equipe); assert.equal(c.de.id, a.conta.id);
  const foto = await equipe.n.get(c.arquivo); assert.equal(foto.status, 200, "a equipe abre a foto");
  assert.equal((await equipe.n.patch(`/v1/equipe/camisetas/${c.id}`, { estado: "separada" })).status, 422, "foto não vai para a separação");
  assert.equal((await equipe.n.patch(`/v1/equipe/camisetas/${c.id}`, { estado: "entregue" })).status, 200);
  assert.ok((await M.Autonomo.findByPk(a.conta.id)).camisetaEm); assert.equal((await reservar(a)).status, 201);
});
test("foto recusada: a pessoa lê o motivo, continua sem reservar e envia outra", async () => {
  const a = await semCamiseta(), equipe = await novaEquipe(); await enviar(a); const [c] = await naFila(equipe);
  assert.equal((await equipe.n.patch(`/v1/equipe/camisetas/${c.id}`, { estado: "recusada", motivo: "A foto não está nítida" })).status, 200);
  assert.equal((await M.Autonomo.findByPk(a.conta.id)).camisetaEm, null); assert.equal((await reservar(a)).corpo.error, "sem-camiseta");
  assert.equal((await enviar(a)).status, 201); assert.equal((await naFila(equipe)).length, 1);
});
test("uma foto por vez, só imagem, e a de outra pessoa não vale nem abre", async () => {
  const a = await semCamiseta(), b = await semCamiseta();
  assert.ok((await enviar(a, PDF)).status >= 400, "PDF não é foto"); assert.equal((await enviar(a)).status, 201); assert.equal((await enviar(a)).status, 409);
  const dela = await M.Camiseta.findOne({ where: { contaId: a.conta.id, estado: "analise" } });
  assert.equal((await b.n.get(`/v1/arquivos/${dela.arquivoId}/conteudo`)).status, 404);
  assert.equal((await b.n.post(`${URL}/foto/confirmar`, { arquivo: dela.arquivoId })).corpo.error, "sem-arquivo");
  assert.equal((await enviar(await novoAutonomo())).corpo.error, "ja-tem");
});
test("quem já tinha pedido troca pela foto, e desistir da foto volta ao começo", async () => {
  const a = await semCamiseta(), equipe = await novaEquipe();
  await trocarRegras({ CAMISETA_VALOR: 0 }); await a.n.post(URL, { tamanho: "M", modo: "retirada" }); assert.equal((await enviar(a)).status, 201);
  assert.equal((await equipe.n.get("/v1/equipe/camisetas?estado=pedida")).corpo.itens.length, 0, "ninguém separa à toa");
  assert.ok((await a.n.delete(URL)).status < 300); assert.equal((await naFila(equipe)).length, 0); assert.equal((await a.n.post(URL, { tamanho: "M", modo: "retirada" })).status, 201);
});
test("a equipe marcou na ficha: a foto que esperava sai da fila", async () => {
  const a = await semCamiseta(), equipe = await novaEquipe(); await enviar(a);
  assert.equal((await equipe.n.post(`/v1/equipe/contas/autonomo/${a.conta.id}/camiseta`, { recebeu: true })).status, 200); assert.equal((await naFila(equipe)).length, 0);
});
test("com a regra desligada, reserva sem a camiseta", async () => { await trocarRegras({ CAMISETA_NA_RESERVA: false }); assert.equal((await reservar(await semCamiseta())).status, 201); });
test("a config traz o aviso de toda missão", async () => {
  const { opcoes } = (await (await novoAutonomo()).n.get("/v1/config")).corpo; assert.deepEqual(opcoes.lembretes.map(([id]) => id), ["comida", "transporte", "camiseta", "epi"]);
});
const FIM = new Error("fim");
const migrar = (antes, ver) => M.sequelize.transaction(async (transaction) => {
  const sql = (t) => M.sequelize.query(t, { transaction }); await migracao.down(sql); await antes(sql); await migracao.up(sql);
  await ver((await sql("SELECT versao, valores, mudancas FROM regras_versoes ORDER BY versao DESC LIMIT 1"))[0][0]); throw FIM;
}).catch((e) => { if (e !== FIM) throw e; });
test("migração 182: publica as regras pedidas em uma versão nova", () => migrar(async () => {}, ({ versao, valores, mudancas }) => {
  assert.equal(versao, 2); assert.equal(valores.HORAS_MAX, 10); assert.deepEqual(valores.SUSPENSAO_DIAS, [1, 3, 5]); assert.equal(valores.SUSPENSAO_SEM_ANTECIPAR, true); assert.ok(mudancas.length >= 3);
}));
test("migração 182: o que a equipe já mudou no painel fica como ela deixou", () => migrar(async (sql) => {
  await sql("INSERT INTO regras_versoes (versao, valores, mudancas, por_nome, motivo) SELECT 2, valores || '{\"HORAS_MAX\": 12, \"SUSPENSAO_DIAS\": [2]}', '[]', 'Equipe', 'dela' FROM regras_versoes WHERE versao = 1");
}, ({ valores }) => { assert.equal(valores.HORAS_MAX, 12); assert.deepEqual(valores.SUSPENSAO_DIAS, [2]); }));
