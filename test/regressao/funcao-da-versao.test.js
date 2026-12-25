/**
 * 25/12/2026. O curso e a conquista que a função pede eram lidos da regra de hoje. Bastava a equipe passar a pedir curso para a missão já publicada
 * fechar para quem podia reservar, e a busca "só o que posso fazer" a escondia. Vale o que a função pedia quando a missão foi publicada.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { regrasAgora } from "../../src/features/regras/regras.service.js";
import { descer, limpar, novaEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
test("curso pedido depois da publicação não fecha a missão antiga, e vale para a nova", async () => {
  const e = await novaEmpresa(), a = await novoAutonomo(), nova = (emHoras) => novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras, funcao: "caixa" });
  const velha = await nova(20);
  await trocarRegras({ FUNCOES: (await regrasAgora()).valores.FUNCOES.map((f) => (f.id === "caixa" ? { ...f, curso: true } : f)) });
  const depois = await nova(40);
  assert.deepEqual(ok(await a.n.get("/v1/autonomo/missoes?liberadas=true")).itens.map((m) => m.id), [velha.id]);
  ok(await a.n.post(`/v1/missoes/${velha.id}/reserva`), 201);
  const r = await a.n.post(`/v1/missoes/${depois.id}/reserva`); assert.deepEqual([r.status, r.corpo.error], [422, "requisitos"]);
});
