/** 25/12/2026: a 113 e a 131 não subiam de novo depois de desfeitas: o texto trocado ficava, e a subida procurava o antigo. */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { desfazerAte } from "../../apoio/desfazer.js";
import { descer, limpar, modelos as M, subir } from "../../apoio/index.js";
import { gravarInicial, json } from "../../../src/utils/conteudo-inicial.js";

const PASTA = new URL("../../../migrations/", import.meta.url), ALVO = "113-regras-e-modulos.js", FIM = new Error("fim");
before(async () => { await subir(); await limpar(); }); after(descer);
/** Tudo em uma transação que se desfaz: o banco fica como estava. */
const semGravar = (fn) => M.sequelize.transaction(async (transaction) => { await fn((texto) => M.sequelize.query(texto, { transaction })); throw FIM; }).catch((e) => { if (e !== FIM) throw e; });
const refazer = async (sql) => { for (const n of readdirSync(PASTA).filter((f) => f.endsWith(".js") && f >= ALVO).sort()) await (await import(new URL(n, PASTA))).up(sql); };
const vale = async (sql, chave) => (await sql(`SELECT versao, valor, inicial, em FROM conteudos_versoes WHERE chave = '${chave}' ORDER BY versao DESC LIMIT 1`))[0][0];
const todas = async (sql) => (await sql("SELECT versao, md5(valor::text) AS valor FROM conteudos_versoes ORDER BY versao"))[0];
const CHAVES = ["legal", "duvidas", "seguro"];
const editar = (sql, chave, valor) => sql(`INSERT INTO conteudos_versoes (versao, chave, valor, motivo) SELECT max(versao) + 1, '${chave}', ${json(valor)}, 'Editado pela equipe' FROM conteudos_versoes`);

test("sem texto da equipe: desce até a 112 com o texto de antes, sobe de novo igual, duas vezes, e nenhuma versão some", () => semGravar(async (sql) => {
  const antes = Object.fromEntries(await Promise.all(CHAVES.map(async (c) => [c, (await vale(sql, c)).valor])));
  for (let vez = 0; vez < 2; vez++) {
    const havia = await todas(sql); await desfazerAte(sql, ALVO);
    const velho = JSON.stringify([(await vale(sql, "legal")).valor, (await vale(sql, "duvidas")).valor, (await vale(sql, "seguro")).valor]);
    assert.match(velho, /pelo menos 6 meses, como pede/); assert.match(velho, /De 2 horas antes do início/); assert.match(velho, /Operador de caixa, reposição, estoque/); assert.doesNotMatch(velho, /\{(acesso_meses|seguro_horas|funcoes|antecipacao|separa|exigencias)\}/);
    await refazer(sql); for (const c of CHAVES) assert.deepEqual((await vale(sql, c)).valor, antes[c], c);
    assert.deepEqual((await todas(sql)).slice(0, havia.length), havia, "versão antiga mudou ou sumiu");
  }
}));
test("com texto da equipe: desce e sobe, e o dela continua valendo; os termos dela nem ganham versão nova", () => semGravar(async (sql) => {
  const dela = {}; for (const c of CHAVES) { const { valor } = await vale(sql, c); dela[c] = c === "legal" ? { ...valor, versao: "9.0" } : c === "seguro" ? { ...valor, nota: "Texto da equipe." } : { ...valor, empresa: [{ q: "Da equipe?", a: "Sim." }] }; await editar(sql, c, dela[c]); }
  const termos = await vale(sql, "legal");
  const conferir = async (quando) => { for (const c of CHAVES) { const v = await vale(sql, c); assert.deepEqual(v.valor, dela[c], `${c}, ${quando}`); assert.equal(v.inicial, false); } assert.deepEqual(await vale(sql, "legal"), termos, quando); };
  await desfazerAte(sql, ALVO); await conferir("desfeita"); await refazer(sql); await conferir("refeita");
}));
test("se o texto inicial virou outro no meio, a subida para e diz qual é", () => semGravar(async (sql) => {
  await desfazerAte(sql, ALVO); const { valor } = await vale(sql, "seguro"); await gravarInicial(sql, "seguro", { ...valor, cobre: ["Outra frase."] });
  await assert.rejects(refazer(sql), /texto inicial de seguro mudou/);
}));
