/** A pessoa troca o documento enquanto a equipe responde: ninguém aprova o que não viu, e o aprovado não se perde. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { down, up } from "../../migrations/056-dois-arquivos-do-documento.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const FOTO = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#0a7" } }).jpeg().toBuffer();
const TROCAR = { trocar: true }, BASE = "/v1/documentos/endereco";
const chegar = async (n) => { const e = (await n.post(BASE, TROCAR)).corpo; assert.equal((await n.put(e.enviarPara, FOTO)).status, 200); return e.id; };
const confirmar = (n, arquivo) => n.post(`${BASE}/confirmar`, { arquivo, ...TROCAR });
async function emAnalise() {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()], a = await chegar(p.n); await confirmar(p.n, a);
  const d = await M.Documento.findOne({ where: { contaId: p.conta.id } });
  return { p, d, a, decidir: (corpo) => equipe.n.post(`/v1/equipe/documentos/${d.id}/decisao`, corpo) };
}
test("a pessoa troca enquanto a equipe aprova: o arquivo novo nunca sai aprovado sem ser visto", async () => {
  for (let volta = 0; volta < 6; volta++) {
    await limpar();
    const { p, d, a, decidir } = await emAnalise(), b = await chegar(p.n);
    const [r, c] = await Promise.all([decidir({ decisao: "aprovar", arquivo: a }), confirmar(p.n, b)]);
    assert.equal(c.status, 200, JSON.stringify(c.corpo)); await d.reload();
    assert.deepEqual([d.situacao, d.arquivoId], ["analise", b]);
    if (r.status === 200) assert.deepEqual(d.anteriores, [a], "aprovado primeiro: fica para comparar");
    else { assert.deepEqual([r.status, r.corpo.error], [409, "arquivo-trocado"]); assert.deepEqual(d.anteriores, []); }
  }
});
test("dois aparelhos trocam ao mesmo tempo: fica um só em análise, com o aprovado guardado", async () => {
  const { p, d, a, decidir } = await emAnalise(); await decidir({ decisao: "aprovar", arquivo: a });
  const b = await chegar(p.n); await confirmar(p.n, b); const c = await chegar(p.n);
  const r = await Promise.all([confirmar(p.n, b), confirmar(p.n, c)]); assert.ok(r.every((x) => [200, 422].includes(x.status)), JSON.stringify(r.map((x) => x.corpo)));
  await d.reload(); assert.equal(d.situacao, "analise"); assert.equal(d.arquivoId, c); assert.deepEqual(d.anteriores, [a]);
});
test("desfazer a migração com aprovado e novo juntos fica com o arquivo do documento", async () => {
  const { p, d, a, decidir } = await emAnalise(); await decidir({ decisao: "aprovar" }); const b = await chegar(p.n); await confirmar(p.n, b);
  assert.equal(await M.Arquivo.count({ where: { contaId: p.conta.id } }), 2);
  const t = await M.sequelize.transaction(), sql = (q) => M.sequelize.query(q, { transaction: t });
  try { await down(sql); assert.deepEqual((await M.Arquivo.findAll({ where: { contaId: p.conta.id }, transaction: t })).map((x) => x.id), [b]); await up(sql); } finally { await t.rollback(); }
  await d.reload(); assert.deepEqual(d.anteriores, [a]);
});
