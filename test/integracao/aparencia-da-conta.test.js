/** 28/12/2026: as escolhas de leitura seguem a conta para outro aparelho, e um valor que não existe é recusado sem mudar nada. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, novaEmpresa, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ESCOLHAS = { negrito: "sim", leitura: "folga", foco: "forte", semana: "segunda" };
test("autônomo, empresa e admin guardam as escolhas de leitura", async () => {
  for (const p of [await novoAutonomo(), await novaEmpresa(), await novaEquipe()]) {
    assert((await p.n.patch("/v1/conta/preferencias", ESCOLHAS)).status < 300);
    for (const k of Object.keys(ESCOLHAS)) assert.equal((await p.n.patch("/v1/conta/preferencias", { [k]: "outro" })).status, 400, k);
    const { corpo } = await p.n.get("/v1/conta/preferencias"); assert.deepEqual(Object.fromEntries(Object.keys(ESCOLHAS).map((k) => [k, corpo[k]])), ESCOLHAS);
  }
});
