import assert from "node:assert/strict";
import { after, test } from "node:test";
import * as modelos from "../../../src/models/index.js";

const { sequelize, ...todos } = modelos;
after(() => sequelize.close());
test("cada model bate com a tabela, coluna por coluna", async () => {
  for (const M of Object.values(todos)) {
    const colunas = Object.keys(await sequelize.getQueryInterface().describeTable(M.tableName)).sort();
    const campos = Object.values(M.rawAttributes).filter((a) => a.type.key !== "VIRTUAL").map((a) => a.field).sort();
    assert.deepEqual(campos, colunas, M.tableName);
    await M.findOne();
  }
});
