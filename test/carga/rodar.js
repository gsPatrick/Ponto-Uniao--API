/**
 * Testes de carga: API própria, em outra porta, e banco próprio.
 *   npm run test:carga                       leve: confere se os cenários funcionam. O tempo não vale como medida.
 *   npm run test:carga -- --medir            carga cheia, com as metas. Só com a máquina sem outra coisa pesada.
 *   npm run test:carga -- mesma-missao       um cenário
 * Os limites de tentativas da API ficam ligados: resposta 429 é contada à parte.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { bancoDeTeste, esvaziar, prepararBanco } from "../apoio/banco-de-teste.js";
import { abrirRodada, conferirEspaco } from "../apoio/rodada.js";
import { criarCliente } from "./cliente.js";
import { conferir } from "./conferir.js";
import { METAS, TAMANHO } from "./metas.js";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url)), args = process.argv.slice(2);
const MEDIR = args.includes("--medir"), nivel = MEDIR ? "cheia" : "leve", escolhidos = args.filter((a) => !a.startsWith("--"));
const estranho = escolhidos.find((n) => !METAS[n]); if (estranho) throw new Error(`Cenário desconhecido: ${estranho}. Existem: ${Object.keys(METAS).join(", ")}`);
const PORTA = Number(process.env.CARGA_PORTA ?? 9890), BANCO = bancoDeTeste(process.env.CARGA_BANCO || `postgres://${os.userInfo().username}@localhost:5432/ponto_uniao_carga_test`, "_carga_test");
const ocupada = () => os.loadavg()[0] > os.cpus().length * 0.3;
if (MEDIR && ocupada()) throw new Error(`A máquina está ocupada (carga ${os.loadavg()[0].toFixed(1)}). O número não valeria: feche o resto e tente de novo.`);

conferirEspaco(MEDIR ? 10_240 : undefined); // [EX] a carga cheia guarda bem mais dados
const rodada = abrirRodada();
const env = { ...process.env, ...rodada.env, NODE_ENV: "test", DATABASE_URL: BANCO, DATABASE_POOL: "10", PORT: String(PORTA), ARQUIVOS_PASTA: rodada.pasta, PAGAMENTOS_MODO: "manual", LOG_NIVEL: "error" };
Object.assign(process.env, env); // antes de abrir qualquer arquivo de src
const { semear } = await import("./semear.js");
const uso = await import("./cenarios/uso.js"), disputas = await import("./cenarios/disputas.js");
const CENARIOS = { "dia-comum": uso.diaComum, "pico-da-tarde": uso.diaComum, "mesma-missao": disputas.mesmaMissao, "mesma-turma": disputas.mesmaTurma, "mesmo-saldo": disputas.mesmoSaldo, "repasse-da-semana": disputas.repasseDaSemana, "volume-guardado": uso.volume, "volume-extremo": uso.volumeExtremo, resistencia: uso.resistencia };

await prepararBanco(BANCO, { doZero: true });
execFileSync(process.execPath, ["scripts/migrate.js"], { cwd: RAIZ, env, stdio: ["ignore", "ignore", "inherit"] });
const base = `http://127.0.0.1:${PORTA}/api`, api = spawn(process.execPath, ["app.js"], { cwd: RAIZ, env, stdio: ["ignore", "inherit", "inherit"] });
const c = new pg.Client({ connectionString: BANCO }); await c.connect();
let caiu = false; api.on("exit", () => { caiu = true; });
const noAr = async () => { for (const fim = Date.now() + 30_000; Date.now() < fim && !caiu;) { try { if ((await fetch(`${base}/v1/config`)).ok) return; } catch { /* ainda subindo */ } await new Promise((r) => setTimeout(r, 100)); } throw new Error("a API de carga não subiu"); };
const memoria = async () => Number(execFileSync("ps", ["-o", "rss=", "-p", String(api.pid)], { encoding: "utf8" }));

const linhas = [];
let parou = false; const parar = () => { parou = true; api.kill("SIGTERM"); }; process.on("SIGINT", parar).on("SIGTERM", parar);
try {
  console.log("Guardado:", await semear(c, TAMANHO[nivel]));
  await noAr();
  const x = { pedir: criarCliente(base), c, env, tamanho: TAMANHO[nivel], memoria };
  for (const nome of escolhidos.length ? escolhidos : Object.keys(METAS)) {
    if (parou) break;
    const meta = METAS[nome], r = await CENARIOS[nome](x, meta[nivel]), falhas = [...(r.falhas ?? []), ...await conferir(c)];
    if (caiu) falhas.push("a API caiu");
    if (r.erros > meta.erros) falhas.push(`${(r.erros * 100).toFixed(2)}% de erros`);
    if (MEDIR) for (const k of ["p50", "p95", "p99", "segundos", "piora", "memoria"]) if (meta[k] && r[k] > meta[k]) falhas.push(`${k} de ${Math.round(r[k] * 100) / 100}, a meta é ${meta[k]}`);
    linhas.push({ nome, ...r, falhas });
    console.log(`${falhas.length ? "✖" : "✔"} ${nome}  ${r.pedidos} pedidos, respostas ${JSON.stringify(r.por ?? {})}${MEDIR ? `, p95 ${r.p95 ?? "-"} ms, p99 ${r.p99 ?? "-"} ms` : ""}${falhas.map((f) => `\n    ${f}`).join("")}`);
  }
} finally {
  if (!caiu) { const saiu = new Promise((r) => api.once("exit", r)); api.kill("SIGTERM"); await saiu; }
  await c.end(); await esvaziar(BANCO);
  const sobras = rodada.fechar(); if (sobras.length) console.error(`Os testes deixaram para trás: ${sobras.join(", ")}`);
}
if (parou) process.exit(130);
const ruins = linhas.filter((l) => l.falhas.length).length;
if (MEDIR) {
  const destino = join(RAIZ, "node_modules/.cache/testes"), maquina = { modelo: os.cpus()[0].model, nucleos: os.cpus().length, memoriaGB: Math.round(os.totalmem() / 2 ** 30), sistema: `${os.type()} ${os.release()}`, node: process.version, cargaNoFim: os.loadavg()[0] };
  mkdirSync(destino, { recursive: true }); writeFileSync(join(destino, "carga.json"), JSON.stringify({ em: new Date().toISOString(), maquina, guardado: TAMANHO[nivel], cenarios: linhas }, null, 2));
  console.log(`Relatório: ${join(destino, "carga.json")}`);
} else console.log("Carga leve: vale só para saber se os cenários funcionam. Para medir: npm run test:carga -- --medir");
console.log(`${linhas.length} cenários, ${ruins} com falha`);
process.exit(ruins ? 1 : 0);
