/** O teste apaga tudo o que há no banco: só entra em banco deste computador que termine em _test. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const CASA = ["localhost", "127.0.0.1", "[::1]"];

export function bancoDeTeste(endereco, final = "_test") {
  let u;
  try { u = new URL(endereco); } catch { throw new Error("O endereço do banco de teste não é válido."); }
  const nome = decodeURIComponent(u.pathname.slice(1));
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error("O banco de teste precisa ser Postgres.");
  // ?host= mudaria o destino sem aparecer no endereço.
  if (!CASA.includes(u.hostname) || u.search) throw new Error("Os testes só rodam em um banco deste computador.");
  if (!/^[a-z0-9_]+$/.test(nome) || !nome.endsWith(final)) throw new Error(`Os testes não rodam no banco "${nome}": o nome precisa terminar em ${final}.`);
  return endereco;
}
/** O banco de cada parte: troca {n}, ou põe o número antes de _test. */
export const daParte = (modelo = "", n) => modelo.includes("{n}") ? modelo.replace("{n}", n) : modelo.replace(/_test$/, `_p${n}_test`);

const MARCA = "criado pelos testes do Ponto União";
/** Abre uma conexão, usa e fecha. `banco` troca o nome no endereço. */
export async function comBanco(endereco, fn, banco) {
  const u = new URL(bancoDeTeste(endereco));
  if (banco) u.pathname = `/${banco}`;
  const c = new pg.Client({ connectionString: u.href });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}
/** Volta ao banco vazio. Esvazia em vez de apagar: DROP DATABASE obriga o Postgres a gravar tudo no disco, e já levou minutos com a máquina ocupada. */
export const esvaziar = (endereco) => comBanco(endereco, (c) => c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public"));
/** Apaga só banco que este executor criou. */
export const apagarBanco = (endereco) => comBanco(endereco, async (c) => {
  const nome = new URL(endereco).pathname.slice(1), { rows: [b] } = await c.query("SELECT shobj_description(oid, 'pg_database') AS marca FROM pg_database WHERE datname = $1", [nome]);
  if (b?.marca === MARCA) await c.query(`DROP DATABASE "${nome}"`);
}, "postgres");
/** Cria se faltar, e aí devolve true. Só esvazia banco que este executor criou: um endereço errado nunca leva os dados de outro projeto. */
export async function prepararBanco(endereco, { doZero = false } = {}) {
  const nome = new URL(endereco).pathname.slice(1);
  const antes = await comBanco(endereco, async (c) => {
    const { rows: [b] } = await c.query("SELECT shobj_description(oid, 'pg_database') AS marca FROM pg_database WHERE datname = $1", [nome]);
    if (!b) { await c.query(`CREATE DATABASE "${nome}"`); await c.query(`COMMENT ON DATABASE "${nome}" IS '${MARCA}'`); }
    return b;
  }, "postgres");
  if (!antes) return true;
  if (!doZero) return false;
  if (antes.marca !== MARCA) throw new Error(`O banco ${nome} já existia e não foi criado pelos testes. Se ele é só de teste, apague com: dropdb ${nome}`);
  await esvaziar(endereco);
  return false;
}

export const resumoDe = (arquivo) => createHash("sha256").update(readFileSync(arquivo)).digest("hex").slice(0, 16);
/** Acrescenta as novas. A soma que já estava anotada sai igual, mesmo que o arquivo tenha mudado: quem acusa é o teste. */
export function anotarNovas(antes, pasta) {
  const novas = readdirSync(pasta).filter((f) => f.endsWith(".js") && !antes[f]).sort();
  return { novas, somas: Object.fromEntries([...Object.entries(antes), ...novas.map((f) => [f, resumoDe(join(pasta, f))])].sort()) };
}
/** Migração já aplicada não muda: o banco ficaria com a estrutura antiga, e ninguém perceberia. */
export const conferirMigracoes = (endereco, pasta) => comBanco(endereco, async (c) => {
  await c.query("CREATE TABLE IF NOT EXISTS migracoes_conferidas (nome text PRIMARY KEY, resumo text NOT NULL)");
  const antes = new Map((await c.query("SELECT nome, resumo FROM migracoes_conferidas")).rows.map((l) => [l.nome, l.resumo]));
  const feitas = (await c.query("SELECT nome FROM migracoes ORDER BY nome")).rows.map((l) => l.nome);
  const sumiram = feitas.filter((n) => !existsSync(join(pasta, n))), mudaram = feitas.filter((n) => !sumiram.includes(n) && antes.has(n) && antes.get(n) !== resumoDe(join(pasta, n)));
  if (sumiram.length || mudaram.length) throw new Error(`migração mudou depois de aplicada neste banco: ${[...mudaram, ...sumiram.map((n) => `${n} (sumiu)`)].join(", ")}. Rode com --do-zero, e crie outra migração se ela já foi usada fora daqui.`);
  for (const n of feitas) if (!antes.has(n)) await c.query("INSERT INTO migracoes_conferidas VALUES ($1, $2)", [n, resumoDe(join(pasta, n))]);
});
