/** O dia do Pix que cai em feriado muda pela regra, e a conta é a mesma no código e no banco. Antes, o Pix era prometido para 25/12 e 01/01. */
import assert from "node:assert/strict";
import { test } from "node:test";
import "../apoio/index.js";
import { trocarRegras } from "../apoio/index.js";
import { feriadoDe } from "../../src/config/conteudo/feriados.js";
import { sequelize } from "../../src/config/database.js";
import { regrasAgora } from "../../src/features/regras/regras.service.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { somarDias } from "../../src/utils/tempo.js";

const ler = async (sql, replacements) => (await sequelize.query(sql, { replacements }))[0];
const DIAS = Array.from({ length: 1500 }, (_, i) => somarDias("2026-01-01", i));

test("Natal, Ano-Novo e Sexta-feira Santa: próximo dia útil, anterior ou o mesmo", () => {
  assert.deepEqual(["2026-12-24", "2026-12-26"].map((d) => proximoRepasse(d, 5, "depois")), ["2026-12-28", "2027-01-04"]);
  assert.deepEqual(["2026-12-22", "2026-12-26"].map((d) => proximoRepasse(d, 5, "antes")), ["2026-12-24", "2026-12-31"]);
  assert.equal(proximoRepasse("2026-12-24", 5, "antes"), "2026-12-31", "o dia útil anterior é hoje, e a sexta seguinte também é feriado");
  assert.equal(proximoRepasse("2026-12-24", 5, "manter"), "2026-12-25"); assert.equal(proximoRepasse("2027-03-22", 5, "depois"), "2027-03-29");
  assert.equal(proximoRepasse("2026-12-14", 6, "depois"), "2026-12-19", "sábado escolhido no painel, sem feriado, continua sábado");
});
test("o banco faz a mesma conta, em quatro anos, nas três opções e em cada dia da semana", async () => {
  const feriados = await ler("SELECT d FROM unnest(ARRAY[:DIAS]::date[]) d WHERE feriado_nacional(d) ORDER BY d", { DIAS });
  assert.deepEqual(feriados.map((x) => x.d), DIAS.filter(feriadoDe));
  for (const [dia, feriado] of [[5, "antes"], [5, "manter"], [1, "depois"], [4, "antes"], [0, "depois"], [5, "depois"]]) {
    await trocarRegras({ REPASSE_DIA_SEMANA: dia, REPASSE_FERIADO: feriado }); const { versao } = await regrasAgora();
    const banco = await ler("SELECT repasse_depois_de((d || 'T15:00Z')::timestamptz, :versao)::text AS r FROM unnest(ARRAY[:DIAS]) WITH ORDINALITY x(d, i) ORDER BY i", { DIAS, versao });
    assert.deepEqual(banco.map((x) => x.r), DIAS.map((d) => proximoRepasse(d, dia, feriado)), `${dia} ${feriado}`);
  }
});
