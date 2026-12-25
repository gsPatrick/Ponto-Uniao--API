/** A conta da taxa do Ponto União, com centavos quebrados. Sem banco. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { centavosDe } from "../../src/utils/horas.js";
import { comTaxa, custoDe, taxaDe } from "../../src/utils/taxa.js";

test("a taxa arredonda no centavo, para cima a partir de meio", () => {
  const casos = [[8000, 10, 800], [3083, 10, 308], [3085, 10, 309], [5, 10, 1], [4, 10, 0], [0, 10, 0], [10_000, 1.85, 185], [333, 33.33, 111]];
  for (const [centavos, pct, taxa] of casos) assert.deepEqual([taxaDe(centavos, pct), comTaxa(centavos, pct)], [taxa, centavos + taxa], `${centavos} a ${pct}%`);
});
test("missão antiga, sem taxa gravada, custa só o valor da pessoa", () => {
  for (const taxaPct of [0, null, undefined]) assert.equal(custoDe({ valorHoraCentavos: 2000, taxaPct }, 240), 8000);
});
test("combinar, pedir hora extra e devolver o que não foi trabalhado fecha no centavo", () => {
  for (const taxaPct of [0, 1.85, 10, 12.5]) for (const valorHoraCentavos of [1700, 1799, 2055, 2333]) for (const base of [60, 90, 210, 480]) for (const extra of [0, 30, 90]) for (const feitos of [0, 1, 47, base - 11, base, base + extra]) {
    const m = { valorHoraCentavos, taxaPct }, pessoa = centavosDe(feitos, valorHoraCentavos);
    const pago = custoDe(m, base) + (custoDe(m, base + extra) - custoDe(m, base)) - (custoDe(m, base + extra) - custoDe(m, feitos));
    assert.equal(pago, pessoa + taxaDe(pessoa, taxaPct), JSON.stringify({ ...m, base, extra, feitos }));
  }
});
