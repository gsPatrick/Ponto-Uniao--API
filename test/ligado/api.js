/**
 * A API do teste ligado: porta própria, banco próprio que nasce vazio, contas prontas. Quem chama é Ponto-Uniao--FRONT/test/ligado.mjs.
 * CEP, CNPJ e e-mail são de mentira, como nos outros testes; com --seguir, CEP e CNPJ são os de verdade. Uma porta a mais, só deste computador, serve ao teste:
 *   GET /codigo?email=   o último código mandado para aquele e-mail
 *   GET /link?email=     o último endereço de convite mandado para aquele e-mail
 *   POST /efi            liga a Efí de mentira e devolve a credencial inventada
 *   POST /semear?em=     apaga tudo e refaz as contas, como se fosse aquela hora; volume=zero|comum|casos|muitos escolhe quanto (volumes.js)
 *   POST /relogio?em=    muda a hora da API; sem `em`, volta para a de agora
 */
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { bancoDeTeste, prepararBanco } from "../apoio/banco-de-teste.js";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url)), { PORT, APOIO_PORTA, DATABASE_URL } = process.env;
if (process.env.NODE_ENV !== "test") throw new Error("O teste ligado só roda com NODE_ENV=test.");
await prepararBanco(bancoDeTeste(DATABASE_URL, "_ligado_test"), { doZero: true });
execFileSync(process.execPath, ["scripts/migrate.js"], { cwd: RAIZ, stdio: ["ignore", "ignore", "inherit"] });

// O aviso no aparelho sai de verdade, e só para o navegador que se registrou aqui. Com --seguir, uma pessoa está usando: o CEP também é o de verdade.
const real = globalThis.fetch, PUSH = /^https:\/\/(fcm\.googleapis\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)\//;
const CEP = /^https:\/\/(viacep\.com\.br\/ws|cep\.awesomeapi\.com\.br\/json|brasilapi\.com\.br\/api\/cep)\//;
// O CNPJ também, menos os dos exemplos: estes seguem com a resposta fixa.
const CNPJ = /^https:\/\/brasilapi\.com\.br\/api\/cnpj\/v1\/(?!11222333|11444777|12345678|12ABC345)/i, sai = (u) => PUSH.test(u) || (process.env.CEP_DE_VERDADE === "sim" && (CEP.test(u) || CNPJ.test(u)));
const { codigoPara, limpar } = await import("../apoio/index.js"), { app } = await import("../../app.js"), { VOLUMES } = await import("./volumes.js");
const { enviados } = await import("../../src/providers/email/index.js");
const { iniciarFila, pararFila } = await import("../../src/queues/index.js"), { pararEventos } = await import("../../src/features/eventos/eventos.service.js"), { acertar, adiantar } = await import("../../src/utils/relogio.js");
const imitado = globalThis.fetch; globalThis.fetch = (url, opcoes) => (sai(String(url)) ? real(url, opcoes) : imitado(url, opcoes));
const irPara = (em) => { acertar(); if (em) adiantar(new Date(em) - Date.now()); };
const refazer = async (em, volume) => { await limpar(); irPara(em); await (VOLUMES[volume] ?? VOLUMES.comum)(); }; // limpar() acerta o relógio: a hora entra depois
await refazer().catch((e) => { console.error(`As contas do teste não foram criadas: ${e.message}`, e.sql?.slice(0, 200) ?? e.stack); process.exit(1); });
const servidor = app.listen(Number(PORT), "127.0.0.1");
iniciarFila();
let efi;
const apoio = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), dizer = (corpo, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(corpo)); };
  try {
    if (u.pathname === "/codigo") return dizer({ codigo: codigoPara(u.searchParams.get("email")) ?? null });
    if (u.pathname === "/link") return dizer({ link: enviados.filter((e) => e.para === u.searchParams.get("email")).at(-1)?.texto.match(/\/convite\?g=[\w-]+/)?.[0] ?? null });
    if (req.method === "POST" && u.pathname === "/semear") { await refazer(u.searchParams.get("em"), u.searchParams.get("volume")); return dizer({ ok: true }); }
    if (req.method === "POST" && u.pathname === "/relogio") { irPara(u.searchParams.get("em")); return dizer({ ok: true }); }
    // A Efí de mentira de test/apoio/efi-falsa.js: o painel conversa com ela, neste computador, e devolve a credencial inventada para o teste digitar.
    if (req.method === "POST" && u.pathname === "/efi") { const { subirEfi } = await import("../apoio/efi-falsa.js"), { usarEfiFalsa } = await import("../../src/providers/pagamentos/efi/aberta.js"); efi ??= await subirEfi(); usarEfiFalsa(efi.opcoes); return dizer(efi.credencial); }
    return dizer({ erro: "não existe" }, 404);
  } catch (e) { return dizer({ erro: e.stack }, 500); }
}).listen(Number(APOIO_PORTA), "127.0.0.1");
console.log("API pronta");
const parar = async () => { apoio.close(); await efi?.descer(); await Promise.allSettled([pararEventos(), pararFila()]); servidor.closeAllConnections(); servidor.close(() => process.exit(0)); };
process.on("SIGTERM", parar).on("SIGINT", parar);
