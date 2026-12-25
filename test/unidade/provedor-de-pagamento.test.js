import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { esperaEquipe, provedorDe, simulado, zerarSimulado } from "../../src/providers/pagamentos/index.js";

const OPERACOES = ["criarCobranca", "consultarCobranca", "enviarPix", "consultarPix", "lerAviso"];
beforeEach(zerarSimulado);
test("cada registro usa o provedor com que nasceu; sem nome gravado, vale o do ambiente", () => {
  assert.equal(provedorDe({ provedor: "manual" }).nome, "manual"); assert.equal(provedorDe({ provedor: "simulado" }).nome, "simulado");
  for (const r of [undefined, null, {}, { provedor: null }]) assert.equal(provedorDe(r).nome, "simulado");
  assert.equal(esperaEquipe(), false);
});
test("provedor que não existe para tudo, em vez de cair em outro", () => {
  for (const provedor of ["asaas", "", "toString"]) assert.throws(() => provedorDe({ provedor }), /provedor de pagamento desconhecido/);
});
test("todos os provedores têm as mesmas operações", () => {
  for (const provedor of ["manual", "simulado"]) { const p = provedorDe({ provedor }); for (const o of OPERACOES) assert.equal(typeof p[o], "function", `${provedor}.${o}`); assert.equal(typeof p.esperaEquipe, "boolean"); }
});
test("um Pix que nasceu manual não sai pelo banco, mesmo com o ambiente em simulado", async () => {
  const p = provedorDe({ provedor: "manual" });
  assert.equal((await p.enviarPix({ id: "x", centavos: 100 })).situacao, "enviando"); assert.equal((await p.consultarPix("x")).situacao, "enviando"); assert.equal(simulado.envios.length, 0);
  assert.equal((await provedorDe({}).enviarPix({ id: "x", centavos: 100 })).situacao, "pago"); assert.equal(simulado.envios.length, 1);
});
