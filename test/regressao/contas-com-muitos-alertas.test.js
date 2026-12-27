/** Com 5 mil contas e 200 alertas, contar quem está em verificação levava quase meio segundo: a tabela inteira era lida uma vez por conta. O texto do SQL guarda a forma que o banco sabe resolver de uma vez. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ESTADOS } from "../../src/features/equipe-apoio/contas-estado.js";

test("verificação e suspensão são lidas de uma vez, e não por conta", () => {
  for (const sql of [ESTADOS.autonomo.verificacao, ESTADOS.empresa.verificacao, ESTADOS.autonomo.suspensas]) { assert.match(sql, /^x\.id IN \(SELECT /); assert.doesNotMatch(sql, /= x\.id/); }
  for (const e of [ESTADOS.autonomo.verificacao, ESTADOS.empresa.verificacao]) assert.match(e, /IS NOT NULL/, "um vazio na lista faria NOT IN não devolver ninguém");
});
