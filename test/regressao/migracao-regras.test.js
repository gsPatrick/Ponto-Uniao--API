/**
 * A migração 029 leva para `regras_versoes` o que a equipe já tinha trocado em `conteudos`. Perder a regra do cliente aqui seria grave:
 * a taxa ou o prazo voltaria sozinho ao valor inicial, e ninguém saberia quem tinha trocado. 25/12/2026.
 * Roda a migração de verdade, para trás e para a frente, em uma transação que é desfeita no fim.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { up } from "../../migrations/029-regras-versionadas.js";
import { FUNCOES_PADRAO } from "../../src/config/funcoes.js";
import { REGRAS_PADRAO } from "../../src/config/regras.js";
import { desfazerAte } from "../apoio/desfazer.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

const { sequelize } = M;
before(subir); after(descer); beforeEach(limpar);
const DESFAZER = new Error("desfazer");
/** `antes(sql)` prepara o banco como era; `depois(sql)` confere. Nada fica. */
const migrar = (antes, depois) => assert.rejects(sequelize.transaction(async (transaction) => {
  const sql = (texto) => sequelize.query(texto, { transaction });
  await desfazerAte(sql, "029-regras-versionadas.js"); await antes(sql); await up(sql); await depois(sql, async (texto) => (await sql(texto))[0]);
  throw DESFAZER;
}), DESFAZER);
const j = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`;
const trocou = (sql, conta, chave, antes, em, acao = "conteudo.trocar") => sql(`INSERT INTO auditoria (conta_id, acao, alvo, detalhe, em) VALUES ('${conta.id}', '${acao}', '${chave}', ${j({ antes })}, '${em}')`);
const vale = (sql, conta, chave, valor, em) => sql(`INSERT INTO conteudos (chave, valor, por, atualizado_em) VALUES ('${chave}', ${j(valor)}, '${conta.id}', '${em}')`);
const completas = (mudou) => ({ ...REGRAS_PADRAO, ...mudou });

test("sem troca nenhuma: só a versão 1, com os valores iniciais, e tudo o que existe fica nela", async () => {
  const loja = await novaEmpresa(); await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0] });
  await migrar(async () => {}, async (_, ler) => {
    const vs = await ler("SELECT * FROM regras_versoes"); assert.equal(vs.length, 1); assert.equal(vs[0].versao, 1);
    for (const [k, v] of Object.entries(REGRAS_PADRAO)) assert.deepEqual(vs[0].valores[k], v, k);
    assert.deepEqual(await ler("SELECT DISTINCT regra_versao FROM missoes"), [{ regra_versao: 1 }]);
  });
});
test("cada troca antiga vira uma versão, com valor, pessoa e data; a última é a que estava valendo", async () => {
  const { conta } = await novaEquipe(), caixa = FUNCOES_PADRAO.map((f) => (f.id === "caixa" ? { ...f, nome: "Caixa D'Água :x $1 ?", centavos: 2500 } : f));
  await migrar(async (sql) => {
    await trocou(sql, conta, "regras", null, "2026-12-10T12:00Z"); await trocou(sql, conta, "funcoes", null, "2026-12-15T12:00Z"); await trocou(sql, conta, "regras", completas({ TAXA_MISSAO_PCT: 12 }), "2026-12-20T12:00Z");
    await vale(sql, conta, "regras", completas({ TAXA_MISSAO_PCT: 15, RESERVA_DIAS: 9 }), "2026-12-20T12:00Z"); await vale(sql, conta, "funcoes", caixa, "2026-12-15T12:00Z"); await vale(sql, conta, "frases", [{ id: "a", text: "b" }], "2026-12-15T12:00Z");
  }, async (_, ler) => {
    const vs = await ler("SELECT * FROM regras_versoes ORDER BY versao");
    assert.deepEqual(vs.map((v) => [v.versao, v.valores.TAXA_MISSAO_PCT, v.valores.RESERVA_DIAS, v.valores.FUNCOES.find((f) => f.id === "caixa").centavos]), [[1, 10, 5, 2000], [2, 12, 5, 2000], [3, 12, 5, 2500], [4, 15, 9, 2500]]);
    assert.deepEqual(vs.slice(1).map((v) => [v.por, v.por_nome, v.em.toISOString().slice(0, 10)]), ["10", "15", "20"].map((d) => [conta.id, conta.email, `2026-12-${d}`]));
    assert.deepEqual(vs[1].mudancas, [{ regra: "TAXA_MISSAO_PCT", antes: 10, depois: 12 }]); assert.equal(vs[2].mudancas[0].item, "caixa"); assert.equal(vs[2].mudancas[0].depois.nome, "Caixa D'Água :x $1 ?");
    assert.deepEqual((await ler("SELECT chave FROM conteudos")).map((c) => c.chave), ["frases"], "o resto do conteúdo fica onde estava");
  });
});
test("troca que voltou ao padrão também é história, e o valor inicial é o que vale", async () => {
  const { conta } = await novaEquipe();
  await migrar(async (sql) => { await trocou(sql, conta, "regras", null, "2026-12-10T12:00Z"); await trocou(sql, conta, "regras", completas({ RESERVA_DIAS: 9 }), "2026-12-12T12:00Z", "conteudo.voltar"); },
    async (_, ler) => assert.deepEqual((await ler("SELECT valores->'RESERVA_DIAS' AS d FROM regras_versoes ORDER BY versao")).map((v) => v.d), [5, 9, 5]));
});
test("sem a auditoria, ou com uma regra antiga incompleta, o que estava valendo não se perde", async () => {
  const { conta } = await novaEquipe();
  await migrar((sql) => vale(sql, conta, "regras", { TAXA_MISSAO_PCT: 13 }, "2026-12-20T12:00Z"), async (_, ler) => {
    const [v] = await ler("SELECT * FROM regras_versoes ORDER BY versao DESC LIMIT 1"); assert.deepEqual([v.versao, v.valores.TAXA_MISSAO_PCT, v.valores.RESERVA_DIAS, v.valores.SEGUIDAS_ESCOPO], [2, 13, 5, "unidade"]);
  });
});
test("cada registro antigo fica com a regra que valia quando nasceu, e o ganho ganha a data do repasse", async () => {
  const { conta } = await novaEquipe(), loja = await novaEmpresa(), a = await novoAutonomo(), dados = { empresa: loja.empresa, unidade: loja.unidades[0] };
  const m = await novaMissao({ ...dados, pessoas: [[a.conta, "finalizada"]] }); await novaMissao(dados);
  const p = await M.Participacao.findOne(); await M.Ganho.create({ contaId: a.conta.id, participacaoId: p.id, missaoId: m.id, centavos: 8000 });
  await migrar(async (sql) => {
    await sql(`UPDATE missoes SET criado_em = '2026-12-05T12:00Z' WHERE id = '${m.id}'`); await sql(`UPDATE missoes SET criado_em = '2026-12-21T12:00Z' WHERE id <> '${m.id}'`); await sql("UPDATE ganhos SET criado_em = '2026-12-25T15:00Z'");
    await trocou(sql, conta, "regras", null, "2026-12-20T12:00Z"); await vale(sql, conta, "regras", completas({ TAXA_MISSAO_PCT: 15 }), "2026-12-20T12:00Z");
  }, async (_, ler) => {
    assert.deepEqual((await ler("SELECT regra_versao AS v FROM missoes ORDER BY criado_em")).map((x) => x.v), [1, 2]);
    assert.deepEqual(await ler("SELECT repasse_previsto::text AS dia FROM ganhos"), [{ dia: "2027-01-01" }], "confirmado na sexta vai na sexta seguinte");
    const dias = await ler("SELECT repasse_depois_de(d, 1)::text AS dia FROM unnest(ARRAY['2026-12-24T15:00Z','2026-12-26T01:00Z','2026-12-26T15:00Z']::timestamptz[]) d"); assert.deepEqual(dias.map((x) => x.dia), ["2026-12-25", "2027-01-01", "2027-01-01"]);
  });
});
