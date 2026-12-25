/** O adicional sugerido em domingo, madrugada e feriado, quando a equipe troca a lista de adicionais. */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { feriados } from "../../src/config/conteudo/feriados.js";
import { aplicarRegras } from "../../src/config/regras.js";

afterEach(() => aplicarRegras({}));
// 25/12/2026: a sugestão era o 3º e o 5º item da lista. Com a lista menor, o feriado ficava sem valor; com a maior, virava outra porcentagem.
test("a sugestão é sempre um adicional que a empresa pode escolher", () => {
  const ver = (ADICIONAIS) => { aplicarRegras({ ADICIONAIS }); const { domingo, feriado } = feriados(2026).adicional; return [domingo, feriado]; };
  assert.deepEqual([ver([0, 10, 20, 30, 50]), ver([0, 10, 20]), ver([0, 5, 10, 20, 50]), ver([0])], [[20, 50], [20, 20], [20, 50], [0, 0]]);
});
