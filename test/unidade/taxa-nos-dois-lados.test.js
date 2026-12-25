/** A taxa que a empresa vê na tela e a que a API cobra dão o mesmo centavo. Lê a conta do front, sem copiar. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { comTaxa, taxaDe } from "../../src/utils/taxa.js";

const FRONT = new URL("../../../Ponto-Uniao--FRONT/lib/fee.js", import.meta.url);
/**
 * 25/12/2026: só saíam os `import` de uma linha, e o COMPANY_FEE daqui batia com o do arquivo. O teste ficava vermelho ou verde conforme a frente
 * do front arrumava os imports, sem a conta mudar. Agora cada nome importado vira um valor de mentira, e só ele.
 */
const DE_FORA = { COMPANY_FEE: "10", configNow: '() => ({ empresa: { nomeDaTaxa: "Taxa" } })' };
function semImports(texto) {
  const nomes = new Set();
  const corpo = texto.replace(/^import\s([^;]*?)\sfrom\s*["'][^"']+["'];?/gm, (_, x) => { for (const n of x.replace(/[{}]/g, "").split(",").map((v) => v.trim().split(/\s+as\s+/).at(-1)).filter(Boolean)) nomes.add(n); return ""; });
  return `${[...nomes].map((n) => `const ${n} = ${DE_FORA[n] ?? "undefined"};`).join("\n")}\n${corpo}`;
}
const abrir = (texto) => import(`data:text/javascript,${encodeURIComponent(semImports(texto))}`);
test("a conta do front abre com o import em uma linha, em várias, com outro nome ou com o número no próprio arquivo", async () => {
  const conta = "export const feeOf = (v, pct = COMPANY_FEE) => v * pct;";
  for (const antes of ['import { COMPANY_FEE } from "@/lib/rules";', 'import {\n  COMPANY_FEE,\n} from "@/lib/rules";', 'import { X as COMPANY_FEE } from "@/lib/rules";', "export const COMPANY_FEE = 10;"]) assert.equal((await abrir(`${antes}\n${conta}`)).feeOf(2), 20, antes);
});
test("lib/fee.js do front e utils/taxa.js dão o mesmo centavo", { skip: !existsSync(FRONT) && "o front não está ao lado da API" }, async () => {
  const { feeOf, withFee } = await abrir(readFileSync(FRONT, "utf8"));
  const cent = (v) => Math.round(v * 100);
  for (const pct of [0, 1.85, 2, 7.77, 10, 12.5, 33.33, 100]) for (let c = 0; c <= 30_000; c += c < 500 ? 1 : 37) {
    assert.equal(cent(feeOf(c / 100, pct)), taxaDe(c, pct), `${c} centavos a ${pct}%`); assert.equal(cent(withFee(c / 100, pct)), comTaxa(c, pct));
    assert.equal(cent(feeOf(-c / 100, pct)) + taxaDe(c, pct), 0, "o que volta tem o tamanho do que saiu");
  }
});
