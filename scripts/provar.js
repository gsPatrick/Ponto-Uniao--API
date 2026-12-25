/**
 * npm run test:provas [-- parte do nome]. Desfaz cada correção na memória e confere que a regressão falha.
 * Trecho que não existe mais no código é prova velha: atualize test/regressao/provas.js junto com a mudança.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bancoDeTeste, daParte } from "../test/apoio/banco-de-teste.js";
import { MARCA } from "../test/apoio/relator.js";
import { PROVAS } from "../test/regressao/provas.js";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const filtro = process.argv[2]?.toLowerCase() ?? "";
const DATABASE_URL = bancoDeTeste(daParte(process.env.TESTE_BANCO || "postgres://localhost:5432/ponto_uniao_test", 1));
const env = { ...process.env, NODE_ENV: "test", DATABASE_URL };
const migrou = spawnSync(process.execPath, ["scripts/migrate.js"], { cwd, env, encoding: "utf8" });
if (migrou.status) { console.error(migrou.stderr); process.exit(1); }

let ruins = 0;
for (const { teste, nome, ...troca } of PROVAS.filter((p) => `${p.teste} ${p.nome}`.toLowerCase().includes(filtro))) {
  const rodar = (extra, mais) => {
    const { stdout, stderr } = spawnSync(process.execPath, [...extra, "--test", "--test-reporter=./test/apoio/relator.js", "--test-name-pattern", `^${nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, teste], { cwd, env: { ...env, ...mais }, encoding: "utf8", timeout: 180_000 });
    const linhas = stdout.split("\n").filter((l) => l.startsWith(MARCA)).map((l) => JSON.parse(l.slice(MARCA.length)));
    return { t: linhas.find((l) => l.nome === nome && !l.pulado), tudo: stdout + stderr };
  };
  const com = rodar([], {}), sem = rodar(["--import", "./test/apoio/trocar-fonte.js"], { PROVA: JSON.stringify(troca) });
  const problema = !com.t ? "o teste não existe com este nome" : !com.t.ok ? "o teste já falha com a correção" : /PROVA VELHA/.test(sem.tudo) ? "prova velha: o trecho mudou" : !sem.t ? `não chegou a rodar: ${sem.tudo.slice(-400)}` : sem.t.ok ? "passa mesmo sem a correção" : "";
  if (problema) ruins++;
  console.log(`${problema ? "✖" : "✔"} ${nome}${problema ? `\n  ${problema}` : ""}`);
}
process.exit(ruins ? 1 : 0);
