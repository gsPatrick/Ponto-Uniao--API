/** A 122 e a 123 não mexem em nenhum centavo do que já existia. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { partesDoSaldo, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { desfazerAte } from "../../apoio/desfazer.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

/** Desfaz até a 122 e refaz só o que mexe no livro, na mesma transação, e joga tudo fora: o banco fica como estava, e migração de textos não entra na conta. */
const FIM = new Error("fim"), subirDeNovo = async (sql, nomes) => { for (const n of nomes) await (await import(new URL(`../../../migrations/${n}.js`, import.meta.url))).up(sql); };
const semGravar = (fn) => M.sequelize.transaction(async (transaction) => { await fn((texto) => M.sequelize.query(texto, { transaction }), transaction); throw FIM; }).catch((e) => { if (e !== FIM) throw e; });
before(async () => { await subir(); await limpar(); }); after(descer);
/** Cada linha inteira, menos a coluna nova, e o saldo de cada unidade. */
const livro = async (sql) => [(await sql("SELECT id, md5((to_jsonb(m) - 'modo')::text) AS linha FROM movimentos m ORDER BY id"))[0], (await sql("SELECT unidade_id, sum(centavos)::text AS saldo FROM movimentos GROUP BY 1 ORDER BY 1"))[0]];

test("o livro antigo soma igual antes e depois, centavo por centavo, e tudo o que existia é manual", async () => {
  const l = await novaEmpresa({ unidades: ["A", "B", "C"] }), m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], pagaAntes: true });
  await M.Movimento.bulkCreate(Array.from({ length: 600 }, (_, i) => ({ unidadeId: l.unidades[i % 3].id, tipo: i % 4 ? "recarga" : "missao", centavos: (i % 4 ? 1 : -1) * (1 + ((i * 7919) % 99991)), texto: "x", por: "", detalhe: "", missaoId: i % 3 === 0 && i % 4 === 0 ? m.id : null, chave: randomUUID(), em: new Date() })));
  await semGravar(async (sql, t) => {
    const novo = await livro(sql); assert.equal(novo[0].length, 600); await desfazerAte(sql, "122-modo-nos-registros.js");
    assert.equal((await sql("SELECT 1 FROM information_schema.columns WHERE table_name = 'movimentos' AND column_name = 'modo'"))[0].length, 0); const antigo = await livro(sql); assert.deepEqual(antigo, novo);
    await subirDeNovo(sql, ["122-modo-nos-registros", "123-saldo-e-pix-por-modo", "125-avisos-do-gateway", "126-saida-do-gateway", "127-virada-e-comissao", "132-pix-devolvido"]); assert.deepEqual(await livro(sql), antigo);
    for (const { unidade_id: u, saldo } of antigo[1]) { assert.equal(String(await saldoDe(u, t)), saldo); assert.deepEqual(await partesDoSaldo(u, t), { manual: Number(saldo), automatico: 0 }); }
    for (const tabela of ["movimentos", "missoes", "ganhos", "repasses", "cobrancas"]) assert.equal((await sql(`SELECT count(*)::int AS n FROM ${tabela} WHERE modo <> 'manual'`))[0][0].n, 0, tabela);
  });
});
test("com registro automático, desfazer é recusado em vez de juntar as duas partes", async () => {
  const l = await novaEmpresa(); await M.Movimento.create({ unidadeId: l.unidades[0].id, tipo: "recarga", centavos: 100, texto: "x", chave: randomUUID(), modo: "automatico", em: new Date() });
  await semGravar(async (sql) => { await desfazerAte(sql, "123-saldo-e-pix-por-modo.js"); await assert.rejects(import("../../../migrations/122-modo-nos-registros.js").then((m) => m.down(sql)), /registro automático/); });
});
test("com parte de Pix devolvida, desfazer a 132 é recusado em vez de perder o valor", async () => {
  const a = await novoAutonomo(), l = await novaEmpresa(), m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], pessoas: [[a.conta, "finalizada"]] }), p = await M.Participacao.findOne({ where: { missaoId: m.id } });
  const campos = { contaId: a.conta.id, participacaoId: p.id, missaoId: m.id, centavos: 5000 }, g = await M.Ganho.create(campos); await M.Ganho.create({ ...campos, centavos: 3000, voltaDe: g.id });
  await assert.rejects(M.Ganho.create(campos), /Validation|unique/i, "o ganho da missão continua um só"); await semGravar(async (sql) => { await assert.rejects(import("../../../migrations/132-pix-devolvido.js").then((x) => x.down(sql))); });
});
