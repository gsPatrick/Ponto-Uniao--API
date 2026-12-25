/** A planilha de Encerradas mostra a taxa de cada pessoa, e o total bate com o gasto do Início. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../../src/utils/relogio.js";
import { descer, limpar, novaEmpresa, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
test("cada linha traz a taxa da própria missão, e a missão antiga sai com taxa zero", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo();
  const feita = (taxaPct, valorCentavos, emHoras) => novaMissao({ empresa: e.empresa, unidade: u, emHoras, taxaPct, pessoas: [[a.conta, "finalizada", { horasOkEm: agora(), valorCentavos }]] });
  await feita(10, 3083, -30); await feita(0, 8000, -60);
  const texto = (await e.n.get("/v1/empresa/missoes.csv")).corpo.toString(), [topo, ...linhas] = texto.trim().split("\r\n").map((l) => l.replace(/"/g, "").split(";"));
  assert.deepEqual(topo.slice(-2), ["Taxa do Ponto União", "Total"]); assert.equal(topo.length, 20);
  assert.deepEqual(linhas.map((l) => l.slice(-2)).sort(), [["0,00", "80,00"], ["3,08", "33,91"]]);
});
