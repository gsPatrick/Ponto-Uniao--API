/** 133: cada reação de antes vira um ponto, menos a que a pessoa deu no que é dela, e o que a equipe escreveu na chave `comunidade` continua. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { down, up } from "../../migrations/133-pontos-da-comunidade.js";
import { descer, limpar, modelos as M, novoAutonomo, subir } from "../apoio/index.js";

const FIM = new Error("fim"), semGravar = (fn) => M.sequelize.transaction(async (transaction) => { await fn((texto) => M.sequelize.query(texto, { transaction })); throw FIM; }).catch((e) => { if (e !== FIM) throw e; });
before(async () => { await subir(); await limpar(); }); after(descer);
test("reações viram pontos, sem o próprio, e nada antigo conta como novidade; desfazer devolve a reação", async () => {
  const [a, b, c] = await Promise.all([novoAutonomo(), novoAutonomo(), novoAutonomo()]);
  for (const p of [a, b]) await M.ComunidadePerfil.create({ contaId: p.conta.id, nome: "Lia", mostra: { foto: true, lugar: false, funcoes: false, conquistas: false }, situacao: "ativo", conteudoVersao: 1 });
  const item = await M.ComunidadeItem.create({ contaId: a.conta.id, assunto: "conversa", texto: "Oi", situacao: "publicada", publicadoEm: new Date(), conteudoVersao: 1 });
  await semGravar(async (sql) => {
    const linhas = async (q) => (await sql(q))[0]; await down(sql);
    await sql(`INSERT INTO comunidade_reacoes (conta_id, item_id, reacao) VALUES ('${a.conta.id}', '${item.id}', 'gostei'), ('${b.conta.id}', '${item.id}', 'ajudou'), ('${c.conta.id}', '${item.id}', 'tambem')`);
    await up(sql);
    assert.deepEqual((await linhas("SELECT conta_id FROM comunidade_pontos")).map((l) => l.conta_id).toSorted(), [b.conta.id, c.conta.id].toSorted());
    assert.equal((await linhas("SELECT 1 FROM comunidade_pontos r JOIN comunidade_itens i ON i.id = r.item_id JOIN comunidade_perfis p ON p.conta_id = i.conta_id WHERE r.em > p.visto_em")).length, 0);
    assert.deepEqual((await linhas("SELECT DISTINCT mostra->'pontos' AS p, mostra->'foto' AS f FROM comunidade_perfis")), [{ p: true, f: true }]);
    const [{ valor }] = await linhas("SELECT valor FROM conteudos_versoes WHERE chave = 'comunidade' ORDER BY versao DESC LIMIT 1"); assert.ok(!("reacoes" in valor)); assert.ok(valor.assuntos.length);
    await down(sql); assert.deepEqual(await linhas("SELECT DISTINCT reacao FROM comunidade_reacoes"), [{ reacao: "gostei" }]);
  });
});
