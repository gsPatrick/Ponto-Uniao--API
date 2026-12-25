/** O alerta de chave trocada não pode virar outro lugar onde a chave inteira aparece, nem sair da equipe. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { guardarSenha } from "../../src/utils/cripto.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, SENHA, subir } from "../apoio/index.js";

const D = "/v1/equipe/dinheiro/repasses", INTEIRAS = /52998224725|primeira@|segunda@/;
before(subir); after(descer); beforeEach(limpar);
async function cena() {
  const [a, eq, l] = [await novoAutonomo(), await novaEquipe(), await novaEmpresa()]; await a.conta.update({ senhaHash: await guardarSenha(SENHA) });
  const p = await M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: "2026-12-25", centavos: 8000, taxaCentavos: 0, situacao: "enviando", chaveMascarada: "•••4725", idExterno: "pix-x-1" });
  for (const chave of ["primeira@exemplo.com", "segunda@exemplo.com"]) assert.equal((await a.n.put("/v1/autonomo/pix", { chave, senha: SENHA })).status, 200);
  return { a, eq, l, p };
}
test("a chave inteira só sai em /chave: lista, ficha, planilha, recusa, lote, banco e auditoria têm só a escondida", async () => {
  const { a, eq, p } = await cena(), vistos = [];
  for (const u of [`${D}?situacao=todas`, `${D}/${p.id}`, `${D}/semana`, `${D}.csv?situacao=todas`, `/v1/equipe/contas/autonomo/${a.conta.id}`, "/v1/equipe/filas", "/v1/equipe/auditoria"]) { const r = await eq.n.get(u); assert.equal(r.status, 200, u); vistos.push([u, Buffer.isBuffer(r.corpo) ? r.corpo.toString() : JSON.stringify(r.corpo)]); }
  const recusa = await eq.n.post(`${D}/${p.id}/feito`); assert.equal(recusa.status, 409); vistos.push(["recusa", JSON.stringify(recusa.corpo)], ["lote", JSON.stringify((await eq.n.post(`${D}/feitos`, { ids: [p.id] })).corpo)]);
  const chave = (await eq.n.post(`${D}/${p.id}/chave`)).corpo; assert.equal(chave.chave, "segunda@exemplo.com"); vistos.push(["alerta de /chave", JSON.stringify(chave.alerta)]);
  assert.equal((await eq.n.post(`${D}/${p.id}/feito`, { conferido: chave.alerta.trocadaEm })).status, 200);
  vistos.push(["auditoria", JSON.stringify(await M.Auditoria.findAll())], ["avisos", JSON.stringify(await M.Evento.findAll())], ["pessoa", JSON.stringify((await M.Autonomo.findByPk(a.conta.id, { attributes: { exclude: ["pixCifrado"] } })))]);
  for (const [onde, texto] of vistos) assert.doesNotMatch(texto, INTEIRAS, onde);
});
test("a pessoa e a loja não marcam Pix, não filtram por alerta, e a regra não é pública", async () => {
  const { a, l, p } = await cena();
  for (const x of [a, l]) { assert.equal((await x.n.get(`${D}?alerta=sim`)).status, 401); assert.equal((await x.n.post(`${D}/${p.id}/feito`, { conferido: new Date().toISOString() })).status, 401); assert.doesNotMatch(JSON.stringify((await x.n.get("/v1/regras")).corpo), /CHAVE_PIX_RECENTE_DIAS/); }
  const base = JSON.stringify((await a.n.get("/v1/autonomo/base")).corpo); assert.doesNotMatch(base, /trocada-|pixAnterior|pixTrocado/); assert.equal((await p.reload()).situacao, "enviando");
});
