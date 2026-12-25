/** O banco que nasce hoje é igual ao de quem atualizou, e desfazer não deixa sobra. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { env } from "../../../src/config/env.js";
import { comBanco, conferirMigracoes, esvaziar, resumoDe } from "../../apoio/banco-de-teste.js";

const RAIZ = fileURLToPath(new URL("../../../", import.meta.url)), PASTA = join(RAIZ, "migrations");
const BANCO = env.DATABASE_URL, ARQUIVOS = readdirSync(PASTA).filter((f) => f.endsWith(".js")).sort();
before(() => esvaziar(BANCO));
after(async () => { await esvaziar(BANCO); migrar(); }); // o próximo arquivo desta parte recebe o banco pronto

const migrar = (...args) => {
  const r = spawnSync(process.execPath, ["scripts/migrate.js", ...args], { cwd: RAIZ, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
};
/** Tudo o que define o banco, menos a ordem das colunas: ela muda ao refazer, e nada depende dela. */
const estrutura = () => comBanco(BANCO, async (c) => {
  const ler = async (sql) => (await c.query(sql)).rows.map((l) => Object.values(l).join(" | "));
  return [
    ...await ler("SELECT table_name, column_name, data_type, is_nullable, coalesce(column_default, '') FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2"),
    ...await ler("SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 2"),
    ...await ler("SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2"),
    ...await ler("SELECT tgrelid::regclass::text, tgname, pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1, 2"),
    ...await ler("SELECT proname, prosrc FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = pg_proc.oid AND d.deptype = 'e') ORDER BY 1"),
  ];
});

test("todas as migrações sobem em banco vazio, desfazem uma a uma e sobem de novo iguais", async () => {
  const nada = await estrutura();
  migrar(); const pronto = await estrutura();
  for (let i = ARQUIVOS.length; i > 0; i--) migrar("down");
  const semNada = (await estrutura()).filter((l) => !/^migracoes\b|migracoes_pkey/.test(l));
  assert.deepEqual(semNada, nada, "desfazer deixou sobra");
  migrar(); assert.deepEqual(await estrutura(), pronto);
});
// 25/12/2026: a migração 025 mudou depois de aplicada, e bancos de teste seguiram com a estrutura antiga sem ninguém perceber.
test("migração que muda depois de aplicada é acusada na rodada seguinte", async () => {
  migrar();
  const copia = mkdtempSync(join(tmpdir(), "ponto-migracoes-"));
  try {
    for (const f of ARQUIVOS) copyFileSync(join(PASTA, f), join(copia, f));
    await conferirMigracoes(BANCO, copia); await conferirMigracoes(BANCO, copia);
    writeFileSync(join(copia, ARQUIVOS.at(-1)), "// outra coisa");
    await assert.rejects(conferirMigracoes(BANCO, copia), new RegExp(`mudou depois de aplicada.*${ARQUIVOS.at(-1)}`));
    rmSync(join(copia, ARQUIVOS[0])); await assert.rejects(conferirMigracoes(BANCO, copia), /sumiu/);
  } finally { rmSync(copia, { recursive: true, force: true }); }
});
/** A lista vive no projeto: vale também quando todos os bancos de teste nascem do zero. Anotar: npm run test:migracoes. */
test("nenhuma migração já anotada mudou, e toda migração nova foi anotada", () => {
  const lista = new URL("../../apoio/migracoes.json", import.meta.url); assert(existsSync(lista));
  const anotadas = JSON.parse(readFileSync(lista, "utf8")), agora = Object.fromEntries(ARQUIVOS.map((f) => [f, resumoDe(join(PASTA, f))]));
  assert.deepEqual(Object.keys(anotadas).filter((f) => agora[f] !== anotadas[f]), [], "mudou ou sumiu: desfaça e crie uma migração nova");
  assert.deepEqual(Object.keys(agora).filter((f) => !anotadas[f]), [], "falta anotar: npm run test:migracoes");
});
