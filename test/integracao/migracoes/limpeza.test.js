/** A limpeza entre os testes. Se ela deixar linha para trás, um teste passa ou falha por causa do anterior. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir, trocarRegras } from "../../apoio/index.js";

before(async () => { await subir(); await limpar(); }); after(descer);
/** O que fica de propósito. Tabela nova que não for limpa nem estiver aqui reprova. */
const FICAM = { migracoes: "quais migrações rodaram", migracoes_conferidas: "a soma de cada migração", regras_versoes: "volta só para a versão 1", conteudos_versoes: "volta para os valores iniciais" };
const sql = async (s) => (await M.sequelize.query(s))[0];
/** A soma das migrações só existe quando o banco passou pelo executor. */
const esperadas = async () => (await sql(`SELECT relname AS nome FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND relname IN (${Object.keys(FICAM).map((n) => `'${n}'`)})`)).map((t) => t.nome).sort();
const cheias = async () => {
  const nomes = (await sql("SELECT relname AS nome FROM pg_class WHERE relkind IN ('r', 'p') AND relnamespace = 'public'::regnamespace ORDER BY 1")).map((t) => t.nome);
  const linhas = await sql(nomes.map((n) => `SELECT '${n}' AS nome, count(*)::int AS n FROM "${n}"`).join(" UNION ALL "));
  return linhas.filter((l) => l.n).map((l) => l.nome).sort();
};
test("a limpeza alcança toda tabela do banco, menos as que ficam de propósito", async () => {
  const nomes = (await sql("SELECT relname AS nome FROM pg_class WHERE relkind IN ('r', 'p') AND relnamespace = 'public'::regnamespace")).map((t) => t.nome).filter((n) => !FICAM[n]);
  assert.ok(nomes.length > 30, "a lista de tabelas veio vazia");
  const alcanca = new Set((await sql(limpar.DEPENDENTES)).map((t) => t.nome));
  assert.deepEqual(nomes.filter((n) => !alcanca.has(n)), [], "tabela nova que a limpeza não alcança: ponha em DEPENDENTES, em test/apoio/index.js, ou em FICAM, com o motivo");
});
test("livro, auditoria e regras, que não deixam apagar, saem na limpeza, e a trava deles volta a valer", async () => {
  const { unidades: [u] } = await novaEmpresa(), { conta } = await novaEquipe();
  const encher = async (unidadeId, contaId) => {
    await M.sequelize.transaction((t) => lancar({ unidadeId, tipo: "recarga", centavos: 100, texto: "x", chave: "limpeza" }, t));
    await M.Auditoria.create({ contaId, acao: "teste", alvo: contaId, detalhe: {} });
  };
  await encher(u.id, conta.id); await trocarRegras({ RESERVA_DIAS: 9 });
  await limpar();
  assert.deepEqual(await cheias(), await esperadas()); assert.deepEqual((await sql("SELECT versao FROM regras_versoes")).map((r) => r.versao), [1]);
  const { unidades: [nova] } = await novaEmpresa(), eq = await novaEquipe(); await encher(nova.id, eq.conta.id);
  await assert.rejects(sql("DELETE FROM movimentos")); await assert.rejects(sql("DELETE FROM regras_versoes")); await assert.rejects(sql("UPDATE movimentos SET centavos = 1"));
  await limpar(); assert.deepEqual(await cheias(), await esperadas());
});
test("a limpeza não reinicia a numeração: nenhum teste pode contar com o número 1", async () => {
  // Nem o TRUNCATE de antes voltava a sequência ao começo. Aqui fica provado que ela segue de onde estava.
  const criar = async () => (await M.Auditoria.create({ contaId: null, acao: "teste", alvo: "x", detalhe: {} })).id;
  const um = await criar(); await limpar(); assert.ok(Number(await criar()) > Number(um)); await limpar();
});
