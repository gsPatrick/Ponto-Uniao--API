/**
 * Testes de carga: API própria, em outra porta, e banco próprio.
 *   npm run test:carga                       leve: confere se os cenários funcionam. O tempo não vale como medida.
 *   npm run test:carga -- --medir            carga cheia, com as metas. Só com a máquina sem outra coisa pesada.
 *   npm run test:carga -- --medir --ocupada  mede com outros programas abertos. A carga da máquina vai junto de cada número.
 *   npm run test:carga -- --medir --fraco    imita um servidor pequeno, só no Mac
 *   npm run test:carga -- mesma-missao       um cenário
 *   ... --medir dia-comum --por-segundo=20,30 --segundos=60   procura até onde uma cópia da API aguenta. As metas de tempo não mudam
 * Os limites de tentativas da API ficam ligados: resposta 429 é contada à parte.
 */
import { createECDH } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, openSync, writeFileSync } from "node:fs";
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
const opcao = (nome) => args.find((a) => a.startsWith(`--${nome}=`))?.split("=")[1].split(",").map(Number);
const RITMOS = opcao("por-segundo"), SEGUNDOS = opcao("segundos")?.[0], TELAS = opcao("telas")?.[0];
if ([...(RITMOS ?? []), SEGUNDOS ?? 1].some((n) => !(n > 0))) throw new Error("--por-segundo e --segundos pedem números maiores que zero");
const PORTA = Number(process.env.CARGA_PORTA ?? 9890), BANCO = bancoDeTeste(process.env.CARGA_BANCO || `postgres://${os.userInfo().username}@localhost:5432/ponto_uniao_carga_test`, "_carga_test");
/** Imita um servidor pequeno: só os núcleos lentos do Mac, 384 MB e metade das conexões. O banco continua rápido, então ainda não é o servidor de verdade. */
const FRACO = args.includes("--fraco"); if (FRACO && os.platform() !== "darwin") throw new Error("--fraco só existe no Mac");
const ocupada = () => os.loadavg()[0] > os.cpus().length * 0.3;
const cargaAgora = () => Math.round(os.loadavg()[0] * 10) / 10;
if (MEDIR && ocupada() && !args.includes("--ocupada")) throw new Error(`A máquina está ocupada (carga ${os.loadavg()[0].toFixed(1)}). O número não valeria: feche o resto e tente de novo.`);

conferirEspaco(MEDIR ? 7_168 : undefined); // a carga cheia guarda mais dados: medido em 28/12/2026, veja Testes.md
const rodada = abrirRodada();
/** Chaves de notificação só desta rodada. */
function parDeTeste() { const k = createECDH("prime256v1"); k.generateKeys(); return { VAPID_CONTATO: "https://example.com", VAPID_PUBLICA: k.getPublicKey("base64url"), VAPID_PRIVADA: Buffer.from(k.getPrivateKey("hex").padStart(64, "0"), "hex").toString("base64url") }; }
const env = { ...process.env, ...rodada.env, NODE_ENV: "test", DATABASE_URL: BANCO, DATABASE_POOL: FRACO ? "5" : "10", PORT: String(PORTA), ARQUIVOS_PASTA: rodada.pasta, PAGAMENTOS_MODO: "manual", ENVIO_FINGIDO_MS: "60", ...parDeTeste(), LOG_NIVEL: "error" };
Object.assign(process.env, env); // antes de abrir qualquer arquivo de src
const { semear } = await import("./semear.js");
const filas = await import("./cenarios/filas.js"), uso = await import("./cenarios/uso.js"), telas = await import("./cenarios/telas.js"), disputas = await import("./cenarios/disputas.js");
const CENARIOS = { "telas-abertas": telas.telasAbertas, "aviso-para-todos": filas.avisoParaTodos, avalanche: uso.avalanche, "dia-comum": uso.diaComum, "pico-da-tarde": uso.diaComum, "mesma-missao": disputas.mesmaMissao, "mesma-turma": disputas.mesmaTurma, "mesmo-saldo": disputas.mesmoSaldo, "repasse-da-semana": disputas.repasseDaSemana, "volume-guardado": uso.volume, "volume-extremo": uso.volumeExtremo, resistencia: uso.resistencia };

await prepararBanco(BANCO, { doZero: true });
execFileSync(process.execPath, ["scripts/migrate.js"], { cwd: RAIZ, env, stdio: ["ignore", "ignore", "inherit"] });
const CACHE = join(RAIZ, "node_modules/.cache/testes"), REGISTRO = join(CACHE, "carga-api.log"); mkdirSync(CACHE, { recursive: true });
const registro = openSync(REGISTRO, "w"); // com a API no limite, são milhares de linhas
const base = `http://127.0.0.1:${PORTA}/api`, api = spawn(...(FRACO ? ["taskpolicy", ["-b", process.execPath, "--max-old-space-size=384", "app.js"]] : [process.execPath, ["app.js"]]), { cwd: RAIZ, env, stdio: ["ignore", registro, registro] });
const c = new pg.Client({ connectionString: BANCO }); await c.connect();
let caiu = false; api.on("exit", () => { caiu = true; });
const noAr = async () => { for (const fim = Date.now() + 30_000; Date.now() < fim && !caiu;) { try { if ((await fetch(`${base}/v1/config`)).ok) return; } catch { /* ainda subindo */ } await new Promise((r) => setTimeout(r, 100)); } throw new Error("a API de carga não subiu"); };
const memoria = async () => Number(execFileSync("ps", ["-o", "rss=", "-p", String(api.pid)], { encoding: "utf8" }));

const linhas = [];
let parou = false; const parar = () => { parou = true; api.kill("SIGTERM"); }; process.on("SIGINT", parar).on("SIGTERM", parar);
try {
  console.log("Guardado:", await semear(c, TAMANHO[nivel]));
  await noAr();
  const x = { pedir: criarCliente(base), base, c, env, tamanho: TAMANHO[nivel], memoria };
  for (const [nome, ritmo] of (escolhidos.length ? escolhidos : Object.keys(METAS)).flatMap((n) => (RITMOS && METAS[n][nivel].porSegundo ? RITMOS.map((r) => [n, r]) : [[n]]))) {
    if (parou) break;
    const meta = METAS[nome], antes = cargaAgora(), pedido = { ...meta[nivel], ...(ritmo && { porSegundo: ritmo, segundos: SEGUNDOS ?? meta[nivel].segundos }), ...(TELAS && { telas: TELAS }) }, r = await CENARIOS[nome](x, pedido), falhas = [...(r.falhas ?? []), ...await conferir(c)];
    if (caiu) falhas.push("a API caiu");
    if (r.erros > meta.erros) falhas.push(`${(r.erros * 100).toFixed(2)}% de erros`);
    if (MEDIR) for (const k of ["p50", "p95", "p99", "segundos", "piora", "memoria", "codigo", "vagaMs"]) if (meta[k] && r[k] > meta[k]) falhas.push(`${k} de ${Math.round(r[k] * 100) / 100}, a meta é ${meta[k]}`);
    if (MEDIR && meta.porMinuto && !(r.porMinuto >= meta.porMinuto)) falhas.push(`${r.porMinuto} avisos por minuto, a meta é ${meta.porMinuto}`);
    const maquina = [antes, cargaAgora()]; linhas.push({ nome, pedido, ...r, maquina, falhas });
    console.log(`${falhas.length ? "✖" : "✔"} ${nome}${ritmo ? ` a ${ritmo} por segundo` : ""}  ${r.pedidos} pedidos, respostas ${JSON.stringify(r.por ?? {})}${MEDIR ? `, ${r.juntos ?? "-"} juntos, ${r.porSegundo ?? "-"} por segundo, p50 ${r.p50 ?? "-"} ms, p95 ${r.p95 ?? "-"} ms, p99 ${r.p99 ?? "-"} ms${["segundos", "piora", "memoria", "atendidos", "depois", "codigo", "entregas", "filaSegundos", "porMinuto", "telas", "chamadas", "vagaMs", "kbPorTela"].filter((k) => r[k]).map((k) => `, ${k} ${Math.round(r[k] * 100) / 100}`).join("")}${r.memoriaMB ? ` (${[r.memoriaMB].flat().join(", ")} MB)` : ""}, carga da máquina ${maquina.join(" → ")}` : ""}${falhas.map((f) => `\n    ${f}`).join("")}`);
  }
} finally {
  if (!caiu) { const saiu = new Promise((r) => api.once("exit", r)); api.kill("SIGTERM"); await saiu; }
  await c.end(); await esvaziar(BANCO);
  const sobras = rodada.fechar(); if (sobras.length) console.error(`Os testes deixaram para trás: ${sobras.join(", ")}`);
}
if (parou) process.exit(130);
const ruins = linhas.filter((l) => l.falhas.length).length;
if (MEDIR) {
  const maquina = { modelo: os.cpus()[0].model, nucleos: os.cpus().length, memoriaGB: Math.round(os.totalmem() / 2 ** 30), sistema: `${os.type()} ${os.release()}`, node: process.version, cargaNoFim: os.loadavg()[0] };
  writeFileSync(join(CACHE, "carga.json"), JSON.stringify({ em: new Date().toISOString(), maquina, guardado: TAMANHO[nivel], cenarios: linhas }, null, 2));
  console.log(`Relatório: ${join(CACHE, "carga.json")}. Erros da API: ${REGISTRO}`);
} else console.log("Carga leve: vale só para saber se os cenários funcionam. Para medir: npm run test:carga -- --medir");
console.log(`${linhas.length} cenários, ${ruins} com falha`);
process.exit(ruins ? 1 : 0);
