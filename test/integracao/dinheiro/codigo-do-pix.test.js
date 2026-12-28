/** O mesmo Pix nunca vira saldo em duas recargas. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { quandoFoiOPix } from "../../../src/utils/codigo-do-pix.js";
import { saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { zerarSimulado } from "../../../src/providers/pagamentos/index.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const D = "/v1/equipe/dinheiro", A = "E1234567820261224123012345678901", B = "E1234567820261224123012345678902";
const pedir = async (loja, value) => (await loja.n.post("/v1/empresa/saldo/recargas", { unit: loja.unidades[0].id, value })).corpo.id;
const confirmar = (eq, id, corpo) => eq.n.post(`${D}/recargas/${id}/confirmar`, corpo);

test("o código guarda, aparece na lista, e o mesmo Pix é recusado em outra recarga, até de outra empresa", async () => {
  const [l1, l2, eq] = [await novaEmpresa(), await novaEmpresa(), await novaEquipe()], [a, b] = [await pedir(l1, 200), await pedir(l2, 200)];
  const r = await confirmar(eq, a, { codigoPix: ` ${A.toLowerCase().slice(0, 12)} ${A.slice(12)}\n` }); assert.deepEqual([r.status, r.corpo.codigoPix], [200, A], JSON.stringify(r.corpo));
  assert.equal((await confirmar(eq, a, { codigoPix: A })).status, 200, "repetir a mesma não é engano"); assert.equal((await confirmar(eq, a, { codigoPix: B })).corpo.error, "ja-conferida");
  const n = await confirmar(eq, b, { codigoPix: A }); assert.deepEqual([n.status, n.corpo.error, n.corpo.recarga], [409, "pix-repetido", a]); assert.match(n.corpo.message, /R\$\s200,00/); assert.ok(n.corpo.message.includes(l1.empresa.nome));
  assert.equal(await saldoDe(l2.unidades[0].id), 0); assert.equal((await confirmar(eq, b, { codigoPix: B })).status, 200); assert.equal(await saldoDe(l2.unidades[0].id), 20000);
  const lista = (await eq.n.get(`${D}/recargas?fase=confirmada`)).corpo.itens; assert.deepEqual(new Set(lista.map((x) => x.codigoPix)), new Set([A, B]));
  assert.equal((await M.Auditoria.findOne({ where: { acao: "recarga.confirmar", alvo: a } })).detalhe.codigoPix, A);
  assert.ok(!JSON.stringify((await l1.n.get("/v1/empresa/saldo")).corpo).includes(A), "a empresa não vê o código");
});
test("sem código também entra, e o que não é código é recusado", async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe(), a = await pedir(loja, 200);
  for (const v of ["", "123", A.slice(1), `${A}9`, "E1234567820261324123012345678901", "E1234567820260230123012345678901", "E1234567820991224123012345678901"]) assert.equal((await confirmar(eq, a, { codigoPix: v })).status, 400, v);
  assert.equal(quandoFoiOPix(A).toISOString(), "2026-12-24T12:30:00.000Z"); assert.equal(await saldoDe(loja.unidades[0].id), 0);
  const r = await confirmar(eq, a, {}); assert.deepEqual([r.status, r.corpo.codigoPix], [200, ""]); assert.equal((await confirmar(eq, await pedir(loja, 300), {})).status, 200, "duas sem código não se confundem");
});
test("dez recargas com o mesmo Pix ao mesmo tempo: entra uma só", async () => {
  const lojas = [await novaEmpresa(), await novaEmpresa()], eq = await novaEquipe(), ids = await Promise.all(Array.from({ length: 10 }, (_, i) => pedir(lojas[i % 2], 100 + i)));
  const l = await Promise.all(ids.map((id) => confirmar(eq, id, { codigoPix: A }))); assert.deepEqual(l.map((r) => r.status).sort(), [200, ...Array(9).fill(409)]);
  assert.ok(l.filter((r) => r.status === 409).every((r) => r.corpo.error === "pix-repetido")); assert.equal(await M.Movimento.count(), 1);
});
test("confirmou na recarga errada: corrigir tudo em Saldos libera o Pix, e corrigir só uma parte não", async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe(), [a, b] = [await pedir(loja, 200), await pedir(loja, 300)]; await confirmar(eq, a, { codigoPix: A });
  const m = await M.Movimento.findOne({ where: { chave: `recarga:${a}` } }), tirar = (valor) => eq.n.post(`${D}/movimentos/${m.id}/corrigir`, { valor, motivo: "Confirmada na recarga errada" }, { "Idempotency-Key": randomUUID() });
  const parte = await tirar(50); assert.ok(parte.status < 300, JSON.stringify(parte.corpo)); assert.equal((await confirmar(eq, b, { codigoPix: A })).corpo.error, "pix-repetido");
  assert.ok((await tirar(150)).status < 300); assert.equal((await confirmar(eq, b, { codigoPix: A })).status, 200); assert.equal(await saldoDe(loja.unidades[0].id), 30000);
});
