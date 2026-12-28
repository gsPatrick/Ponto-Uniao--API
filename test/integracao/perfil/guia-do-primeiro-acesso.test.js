/** O guia do primeiro acesso: fica na conta, vale em outro aparelho e não volta ao restaurar as configurações. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, novaEmpresa, novaEquipe, novoAutonomo, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const P = "/v1/conta/preferencias";
test("conta antiga não vê o guia; quem vê grava onde parou, e restaurar não traz de volta", async () => {
  for (const { n } of [await novoAutonomo(), await novaEmpresa()]) {
    assert.equal((await n.get(P)).corpo.guia, undefined);
    assert.equal((await n.patch(P, { guia: "telas" })).corpo.guia, "telas"); assert.equal((await n.patch(P, { guia: "outro" })).status, 400);
    await n.patch(P, { guia: "feito", texto: "maior" }); const r = (await n.post(`${P}/restaurar`, {})).corpo; assert.deepEqual([r.guia, r.texto], ["feito", undefined]);
  }
  assert.equal((await (await novaEquipe()).n.patch(P, { guia: "dados" })).status, 400);
});
