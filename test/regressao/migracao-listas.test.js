/** Voltar a 107 e a 109 e subir de novo: nada se perde, e o documento que só ligava e desligava ganha a exigência certa. 25/12/2026. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { up as up107 } from "../../migrations/107-listas.js";
import { down as down109, up as up109 } from "../../migrations/109-listas-e-exigencia.js";
import { completarConteudo } from "../../src/features/conteudo/conteudos-ler.service.js";
import { desfazerAte } from "../apoio/desfazer.js";
import { contaNova, descer, limpar, modelos as M, subir } from "../apoio/index.js";

const { sequelize } = M, DESFAZER = new Error("desfazer");
before(subir); after(descer); beforeEach(limpar);
const emTransacao = (fazer) => assert.rejects(sequelize.transaction(async (transaction) => {
  const sql = (t) => sequelize.query(t, { transaction }); await fazer(sql, async (tabela) => (await sql(`SELECT column_name AS c FROM information_schema.columns WHERE table_name = '${tabela}'`))[0].map((l) => l.c)); throw DESFAZER;
}), DESFAZER);
test("109: desce e sobe de novo, e o cadastro no meio continua", async () => {
  await contaNova();
  await emTransacao(async (sql, colunas) => {
    await down109(sql); assert.ok(!(await colunas("cadastros")).includes("conteudo_versao")); assert.equal((await colunas("documentos_para_todos")).length, 0); assert.ok(!(await colunas("empresas")).includes("bloqueio_versao"));
    await up109(sql); assert.ok((await colunas("cadastros")).includes("conteudo_versao")); assert.equal((await sql("SELECT 1 FROM cadastros"))[0].length, 1);
  });
});
test("107: desce, com as que vieram depois, e sobe de novo", async () => {
  await emTransacao(async (sql, colunas) => {
    await desfazerAte(sql, "107-listas.js"); for (const t of ["alertas", "carteiras"]) assert.ok(!(await colunas(t)).includes("conteudo_versao"), t);
    await up107(sql); await up109(sql); for (const t of ["alertas", "carteiras", "cadastros"]) assert.ok((await colunas(t)).includes("conteudo_versao"), t);
  });
});
test("versão antiga de documentos: desligado continua desligado; o do cadastro vira exigido; o resto, opcional", () => {
  const { autonomo } = completarConteudo("documentos", { autonomo: [{ id: "selfie", ligado: true }, { id: "endereco", ligado: true }, { id: "antecedentes", ligado: false }], empresa: [] });
  assert.deepEqual(autonomo.map((d) => d.uso), ["exigido", "opcional", "desligado"]);
});
