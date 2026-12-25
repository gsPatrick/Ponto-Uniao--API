/** A migração 033 leva para `turmas` as turmas que a equipe já tinha cadastrado em `conteudos`. Nenhuma pode se perder, na ida nem na volta. 25/12/2026. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { down, up } from "../../migrations/033-turmas-e-verificacao.js";
import { desfazerAte } from "../apoio/desfazer.js";
import { descer, limpar, modelos as M, novoAutonomo, subir } from "../apoio/index.js";

const { sequelize } = M, DESFAZER = new Error("desfazer");
before(subir); after(descer); beforeEach(limpar);
const migrar = (fn) => assert.rejects(sequelize.transaction(async (transaction) => { const sql = (t) => sequelize.query(t, { transaction }); await desfazerAte(sql, "033-turmas-e-verificacao.js"); await fn(sql, async (t) => (await sql(t))[0]); throw DESFAZER; }), DESFAZER);
const ANTIGAS = [{ id: "caixa-sabado", name: "Caixa d'água :x ?", text: "Texto", place: "Rua A, 1", when: "Todo sábado, 9h", how: "Leve documento" }, { id: "padaria", name: "Padaria", text: "T", place: "Rua B", when: "Dia 12", how: "H" }];
test("as turmas cadastradas antes vêm todas, sem data, e voltam iguais ao desfazer", async () => {
  await migrar(async (sql, ler) => {
    await sql(`INSERT INTO conteudos (chave, valor) VALUES ('presenciais', '${JSON.stringify(ANTIGAS).replaceAll("'", "''")}'::jsonb)`); await up(sql);
    const vindas = await ler("SELECT antiga, nome, lugar, quando_texto, lugares, dia FROM turmas ORDER BY antiga"); assert.deepEqual(vindas.map((t) => [t.antiga, t.nome, t.lugar, t.quando_texto, t.lugares, t.dia]), ANTIGAS.map((a) => [a.id, a.name, a.place, a.when, 20, null]));
    assert.equal((await ler("SELECT 1 FROM conteudos WHERE chave = 'presenciais'")).length, 0); await down(sql); assert.deepEqual((await ler("SELECT valor FROM conteudos WHERE chave = 'presenciais'"))[0].valor.toSorted((a, b) => a.id.localeCompare(b.id)), ANTIGAS);
  });
});
test("sem turma cadastrada, nada aparece; o curso feito e a carteira continuam", async () => {
  const { conta } = await novoAutonomo(); await M.CursoFeito.create({ contaId: conta.id, curso: "caixa", origem: "carteira" });
  await migrar(async (sql, ler) => { await up(sql); assert.equal((await ler("SELECT 1 FROM turmas")).length, 0); await down(sql); assert.equal((await ler("SELECT 1 FROM conteudos WHERE chave = 'presenciais'")).length, 0); assert.deepEqual(await ler("SELECT curso, origem FROM cursos_feitos"), [{ curso: "caixa", origem: "carteira" }]); });
});
