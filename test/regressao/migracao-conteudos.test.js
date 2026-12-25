/**
 * As migrações 101 e 102 levam para `conteudos_versoes` o que a equipe já tinha trocado, e dão a cada registro a versão do dia dele. 25/12/2026.
 * Antes, trocar os termos apagava o texto antigo, e quem tinha aceitado não conseguia mais ler. Roda de verdade, em uma transação que se desfaz.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { down, up } from "../../migrations/101-conteudos-versoes.js";
import { down as down102, up as up102 } from "../../migrations/102-versao-do-conteudo.js";
import { EDITAVEL } from "../../src/config/conteudo/index.js";
import { gravarInicial } from "../../src/utils/conteudo-inicial.js";
import { desfazerAte } from "../apoio/desfazer.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";

const { sequelize } = M, DESFAZER = new Error("desfazer");
before(subir); after(descer); beforeEach(limpar);
const migrar = (antes, depois) => assert.rejects(sequelize.transaction(async (transaction) => {
  const sql = (texto) => sequelize.query(texto, { transaction });
  await desfazerAte(sql, "101-conteudos-versoes.js"); await antes(sql); await up(sql); await up102(sql); await depois(sql, async (texto) => (await sql(texto))[0]);
  throw DESFAZER;
}), DESFAZER);
const j = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`;
const trocou = (sql, conta, chave, antes, em) => sql(`INSERT INTO auditoria (conta_id, acao, alvo, detalhe, em) VALUES ('${conta.id}', 'conteudo.trocar', '${chave}', ${j({ antes })}, '${em}')`);
const vale = (sql, conta, chave, valor, em) => sql(`INSERT INTO conteudos (chave, valor, por, atualizado_em) VALUES ('${chave}', ${j(valor)}, '${conta.id}', '${em}')`);

test("sem troca nenhuma: só os valores iniciais, e todo registro fica neles", async () => {
  const a = await novoAutonomo(); await M.Aceite.create({ contaId: a.conta.id, versao: "0.2", documentos: ["termos"] });
  await migrar(async () => {}, async (_, ler) => { assert.deepEqual((await ler("SELECT DISTINCT inicial FROM conteudos_versoes")).map((l) => l.inicial), [true]); assert.equal((await ler("SELECT 1 FROM aceites a JOIN conteudos_versoes c ON c.versao = a.conteudo_versao AND c.inicial")).length, 1); });
});
test("cada troca antiga vira versão, com quem e quando; WhatsApp e camiseta mudam de nome; aceite antigo aponta para o texto do dia", async () => {
  const { conta } = await novaEquipe(), a = await novoAutonomo(), { minuta, ...legal } = EDITAVEL.legal, L = (versao) => ({ ...legal, versao });
  await migrar(async (sql) => {
    await trocou(sql, conta, "legal", null, "2026-12-10T12:00Z"); await trocou(sql, conta, "legal", L("1.0"), "2026-12-20T12:00Z"); await vale(sql, conta, "legal", L("2.0"), "2026-12-20T12:00Z");
    await trocou(sql, conta, "whatsapp", null, "2026-12-12T12:00Z"); await vale(sql, conta, "whatsapp", { number: "11987654321", sample: "(00) 00000-0000" }, "2026-12-12T12:00Z"); await vale(sql, conta, "localCamiseta", "Rua d'Água, 5 :x ?", "2026-12-13T12:00Z");
    await sql(`INSERT INTO aceites (conta_id, versao, documentos, criado_em) VALUES ('${a.conta.id}', '1.0', '["termos"]', '2026-12-15T12:00Z'), ('${a.conta.id}', '2.0', '["termos"]', '2026-12-21T12:00Z')`);
  }, async (sql, ler) => {
    const vs = await ler("SELECT * FROM conteudos_versoes WHERE NOT inicial ORDER BY versao"); assert.deepEqual(vs.map((v) => v.chave), ["legal", "contatos", "camiseta", "legal"]); assert.ok(vs.every((v) => v.por === conta.id && v.por_nome === conta.email && v.mudancas.length));
    assert.equal(vs[1].valor.whatsapp, "5511987654321"); assert.equal(vs[2].valor.local, "Rua d'Água, 5 :x ?"); assert.equal(vs[2].valor.etapas.retirada.length, 4); assert.equal(vs[0].valor.minuta, false);
    assert.deepEqual((await ler("SELECT a.versao, (SELECT c.valor->>'versao' FROM conteudos_versoes c WHERE c.chave = 'legal' AND c.versao <= a.conteudo_versao ORDER BY c.versao DESC LIMIT 1) AS texto FROM aceites a ORDER BY 1")).map((x) => [x.versao, x.texto]), [["1.0", "1.0"], ["2.0", "2.0"]]);
    // Texto inicial novo, em uma migração: a troca da equipe continua valendo; na chave que ninguém trocou, vale o novo.
    await gravarInicial(sql, "camiseta", { ...EDITAVEL.camiseta, local: "Outro" }); await gravarInicial(sql, "frases", [{ id: "a", text: "nova" }]); await gravarInicial(sql, "chave-nova", { a: 1 });
    const agora = async (chave) => (await ler(`SELECT valor FROM conteudos_versoes WHERE chave = '${chave}' ORDER BY versao DESC LIMIT 1`))[0].valor; assert.equal((await agora("camiseta")).local, "Rua d'Água, 5 :x ?"); assert.equal((await agora("frases"))[0].text, "nova"); assert.deepEqual(await agora("chave-nova"), { a: 1 });
    // Desfazer devolve o que estava valendo.
    await down102(sql); await down(sql); assert.deepEqual((await ler("SELECT chave, valor FROM conteudos ORDER BY chave")).filter((c) => c.chave !== "frases").map((c) => c.chave), ["legal", "localCamiseta", "whatsapp"]);
  });
});
