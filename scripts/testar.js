/**
 * Roda os testes em partes, cada uma com o seu banco, e junta o resultado.
 *   npm test                              tudo, menos carga
 *   npm run test:regressao                uma pasta
 *   npm test -- test/integracao/dinheiro/dinheiro.test.js     um arquivo, ou uma pasta
 *   npm test -- --partes=2                menos partes, para uma máquina ocupada
 *   npm test -- --do-zero test/x.test.js  apaga e recria os bancos antes; a rodada completa sempre faz isso
 *   npm test -- --manter                  deixa os bancos com os dados, para investigar uma falha
 *   npm test -- --hora=23:57              como se fosse essa hora, para achar teste que depende do horário
 *   npm test -- --sorte=7                 embaralha a ordem dos arquivos: acha teste que depende do anterior
 *   npm test -- --congelar test/x.test.js  roda uma cópia do código, para ninguém editar no meio; a completa sempre faz isso
 * Não começa com menos de 4 GB livres. No fim, na falha ou no Ctrl+C, apaga só o que esta rodada criou.
 * TESTE_BANCO troca os bancos: "postgres://localhost:5432/ponto_uniao_{n}_test".
 */
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { bancoDeTeste, conferirMigracoes, daParte, esvaziar, prepararBanco } from "../test/apoio/banco-de-teste.js";
import { abrirRodada, conferirEspaco } from "../test/apoio/rodada.js";
import { congelar } from "../test/apoio/copia.js";
import { MARCA } from "../test/apoio/relator.js";
import { acharTestes, embaralhar, emOrdem, resumir } from "../test/apoio/partes.js";

const AQUI = fileURLToPath(new URL("../", import.meta.url));
const pedidos = process.argv.slice(2), opcao = (nome) => pedidos.find((p) => p.startsWith(`--${nome}=`))?.split("=")[1];
const PARTES = Number(opcao("partes") ?? process.env.TESTE_PARTES ?? 4);
if (!Number.isInteger(PARTES) || PARTES < 1 || PARTES > 16) throw new Error("--partes vai de 1 a 16");

const doArquivo = dotenv.config({ path: join(AQUI, ".env.test"), quiet: true, processEnv: {} }).parsed ?? {};
const hora = opcao("hora") ? ["--import", "./test/apoio/hora.mjs"] : [];
const modelo = process.env.TESTE_BANCO || doArquivo.DATABASE_URL;
const escolhidos = pedidos.filter((p) => !p.startsWith("--"));
const doZero = !escolhidos.length || pedidos.includes("--do-zero");
try { conferirEspaco(); } catch (e) { console.error(e.message); process.exit(1); }
const rodada = abrirRodada(), RAIZ = !escolhidos.length || pedidos.includes("--congelar") ? congelar(AQUI, rodada.pasta) : AQUI;
let arquivos = [];
try { arquivos = emOrdem(acharTestes(RAIZ, escolhidos)); if (opcao("sorte")) arquivos = embaralhar(arquivos, opcao("sorte")); } catch (e) { console.error(e.message); }
if (!arquivos.length) { console.error("Nenhum arquivo de teste encontrado."); rodada.fechar(); process.exit(1); }
const manter = pedidos.includes("--manter"), usados = new Map(), filhos = new Set();
let parou = false;
/** Devolve o código de saída e o que o processo escreveu. */
function rodar(args, env) {
  return new Promise((pronto) => {
    const p = spawn(process.execPath, args, { cwd: RAIZ, env: { ...process.env, ...rodada.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let saida = "";
    filhos.add(p);
    for (const s of [p.stdout, p.stderr]) { s.setEncoding("utf8"); s.on("data", (t) => { saida += t; }); }
    p.on("close", (codigo) => { filhos.delete(p); pronto({ codigo: codigo ?? 1, saida }); });
  });
}
const fila = [...arquivos], resultados = [];
async function parte(n) {
  const banco = bancoDeTeste(daParte(modelo, n));
  const env = { NODE_ENV: "test", DATABASE_URL: banco, ARQUIVOS_MODO: "local", ARQUIVOS_PASTA: mkdtempSync(join(rodada.pasta, "arquivos-")), ...(hora.length && { TESTE_HORA: opcao("hora") }) };
  usados.set(banco, { criado: await prepararBanco(banco, { doZero }) });
  const m = await rodar(["scripts/migrate.js"], env);
  if (m.codigo) throw new Error(`a migração do banco ${new URL(banco).pathname.slice(1)} falhou:\n${m.saida}`);
  await conferirMigracoes(banco, join(RAIZ, "migrations"));
  for (let arquivo; !parou && (arquivo = fila.shift());) {
    const inicio = Date.now();
    const { codigo, saida } = await rodar([...hora, "--test", "--test-concurrency=1", "--test-timeout=180000", "--test-reporter=./test/apoio/relator.js", arquivo], env);
    const linhas = saida.split("\n"), testes = linhas.filter((l) => l.startsWith(MARCA)).map((l) => JSON.parse(l.slice(MARCA.length)));
    const r = { arquivo: relative(RAIZ, arquivo), codigo, testes, ms: Date.now() - inicio, resto: linhas.filter((l) => l && !l.startsWith(MARCA)).join("\n") };
    resultados.push(r);
    const ruins = testes.filter((t) => !t.ok).length;
    console.log(`${codigo || ruins ? "✖" : "✔"} ${r.arquivo}  ${testes.length - ruins}/${testes.length}  ${(r.ms / 1000).toFixed(1)} s`);
  }
}
/** O banco fica vazio e serve para a próxima rodada: apagar obriga o Postgres a gravar tudo no disco, e já levou minutos. */
async function limpar() {
  const sobras = rodada.fechar({ esperados: ["arquivos-", "copia"] });
  for (const [banco, { criado }] of manter ? [] : usados) {
    try { if (criado || doZero) await esvaziar(banco); } catch (e) { sobras.push(`banco ${new URL(banco).pathname.slice(1)}: ${e.message}`); }
  }
  if (sobras.length) console.error(`Os testes deixaram para trás: ${sobras.slice(0, 10).join(", ")}${sobras.length > 10 ? ` e mais ${sobras.length - 10}` : ""}`);
}
const parar = () => { if (parou) return; parou = true; console.error("Parando e limpando."); for (const p of filhos) p.kill("SIGTERM"); };
process.on("SIGINT", parar).on("SIGTERM", parar);
const inicio = Date.now(), quantas = Math.min(PARTES, arquivos.length);
const paradas = (await Promise.allSettled(Array.from({ length: quantas }, (_, i) => parte(i + 1)))).filter((r) => r.status === "rejected").map((r) => r.reason.message);
await limpar();
if (parou) process.exit(130);
const { texto, falhou } = resumir({ arquivos: arquivos.map((a) => relative(RAIZ, a)), resultados, paradas });
console.log(`${texto}\n${quantas} partes, ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
process.exit(falhou ? 1 : 0);
