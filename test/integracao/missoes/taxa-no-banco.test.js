/** A taxa somada pelo banco (comTaxaSql) é a mesma que o código cobra (comTaxa). Se uma mudar sozinha, o gasto do mês deixa de bater com o livro. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { QueryTypes } from "sequelize";
import { comTaxa } from "../../../src/utils/taxa.js";
import { comTaxaSql } from "../../../src/utils/valor-sql.js";
import { descer, modelos as M, subir } from "../../apoio/index.js";

before(subir); after(descer);
test("o banco e o código cobram a mesma taxa em qualquer valor e porcentagem de até duas casas", async () => {
  const valores = [0, 1, 4, 5, 6, 15, 49, 50, 99, 1700, 2055, 3083, 3085, 8000, 12_345, 99_999, 1_234_567];
  const taxas = [0, 0.01, 0.5, 1.15, 1.85, 2, 2.5, 7.77, 10, 12.35, 20, 33.33, 50];
  const linhas = await M.sequelize.query(`SELECT v.centavos::int AS centavos, m.taxa_pct AS pct, ${comTaxaSql("v.centavos::bigint")} AS total
    FROM unnest($1::int[]) AS v(centavos) CROSS JOIN unnest($2::float8[]) AS m(taxa_pct)`, { bind: [valores, taxas], type: QueryTypes.SELECT });
  assert.equal(linhas.length, valores.length * taxas.length);
  assert.deepEqual(linhas.filter((l) => Number(l.total) !== comTaxa(l.centavos, l.pct)), []);
});
