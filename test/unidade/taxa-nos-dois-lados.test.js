/** A taxa que a empresa vê na tela e a que a API cobra dão o mesmo centavo. Lê a conta do front, sem copiar. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { comTaxa, taxaDe } from "../../src/utils/taxa.js";

const FRONT = new URL("../../../Ponto-Uniao--FRONT/lib/fee.js", import.meta.url);
test("lib/fee.js do front e utils/taxa.js dão o mesmo centavo", { skip: !existsSync(FRONT) && "o front não está ao lado da API" }, async () => {
  const texto = readFileSync(FRONT, "utf8").replace(/^import .*$/gm, "const COMPANY_FEE = 10;");
  const { feeOf, withFee } = await import(`data:text/javascript,${encodeURIComponent(texto)}`);
  const cent = (v) => Math.round(v * 100);
  for (const pct of [0, 1.85, 2, 7.77, 10, 12.5, 33.33, 100]) for (let c = 0; c <= 30_000; c += c < 500 ? 1 : 37) {
    assert.equal(cent(feeOf(c / 100, pct)), taxaDe(c, pct), `${c} centavos a ${pct}%`); assert.equal(cent(withFee(c / 100, pct)), comTaxa(c, pct));
    assert.equal(cent(feeOf(-c / 100, pct)) + taxaDe(c, pct), 0, "o que volta tem o tamanho do que saiu");
  }
});
