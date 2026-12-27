/**
 * Uma Efí de mentira, em https e com certificado, no formato da documentação dela. Nada sai deste computador.
 * `f.defeito = (pedido) => ...` estraga a conversa: "cair-antes", "cair-depois", "meio", "demorar", { status, nome } ou { mentir: (corpo) => outro }.
 * `f.debitos` é o dinheiro que saiu de verdade: é nele que se vê um pagamento em dobro.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ESCOPOS } from "../../src/providers/pagamentos/efi/index.js";

export const CLIENTE = { clientId: "Client_Id_falso_0000000000001111", clientSecret: "Client_Secret_falso_segredo_marcado_2222" }, CHAVE = "2c3c7441-b91e-4982-8c25-6105581e18ae", SENHA_P12 = "senha-do-arquivo-marcada";
/** Autoridade, servidor e cliente, feitos na hora: nenhuma chave fica guardada no projeto. */
export function certificados() {
  const pasta = mkdtempSync(join(tmpdir(), "efi-falsa-")), em = (n) => join(pasta, n), ssl = (...a) => execFileSync("openssl", a, { stdio: "pipe" });
  const chave = (n) => ssl("genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-out", em(`${n}.key`));
  try {
    chave("ca"); ssl("req", "-x509", "-new", "-key", em("ca.key"), "-out", em("ca.pem"), "-days", "800", "-subj", "/CN=Autoridade falsa");
    const assinado = (n, extra) => {
      chave(n); writeFileSync(em(`${n}.ext`), extra); ssl("req", "-new", "-key", em(`${n}.key`), "-out", em(`${n}.csr`), "-subj", `/CN=${n}`);
      ssl("x509", "-req", "-in", em(`${n}.csr`), "-CA", em("ca.pem"), "-CAkey", em("ca.key"), "-set_serial", String(Date.now()), "-days", "365", "-extfile", em(`${n}.ext`), "-out", em(`${n}.pem`));
    };
    assinado("servidor", "subjectAltName=IP:127.0.0.1"); assinado("cliente", "extendedKeyUsage=clientAuth");
    const p12 = (senha) => { ssl("pkcs12", "-export", "-inkey", em("cliente.key"), "-in", em("cliente.pem"), "-out", em("c.p12"), "-passout", `pass:${senha}`); return readFileSync(em("c.p12")).toString("base64"); };
    return { ca: readFileSync(em("ca.pem"), "utf8"), key: readFileSync(em("servidor.key")), cert: readFileSync(em("servidor.pem")), p12: p12(""), p12ComSenha: p12(SENHA_P12) };
  } finally { rmSync(pasta, { recursive: true, force: true }); }
}
const erro = (status, nome) => ({ status, corpo: { nome, mensagem: `Erro ${nome}` } });

export async function subirEfi(certs = certificados()) {
  const f = { certs, pedidos: [], tokens: 0, debitos: [], cobs: new Map(), envios: new Map(), escopos: [...ESCOPOS], saldo: "1000.00", chaves: [CHAVE], valeToken: "t1", defeito: null, resultado: () => "REALIZADO", expira: 3600 };
  function responder({ metodo, caminho, corpo, auth }) {
    if (caminho === "/oauth/token") {
      if (auth !== `Basic ${Buffer.from(`${CLIENTE.clientId}:${CLIENTE.clientSecret}`).toString("base64")}`) return { status: 401, corpo: { error: "invalid_client", error_description: "Invalid or inactive credentials" } };
      f.tokens += 1; return { status: 200, corpo: { access_token: f.valeToken, token_type: "Bearer", expires_in: f.expira, scope: f.escopos.join(" ") } };
    }
    if (auth !== `Bearer ${f.valeToken}`) return { status: 401, corpo: { error: "invalid_token" } };
    const [, cob] = caminho.match(/^\/v2\/cob\/(\w+)$/) ?? [], [, envio] = caminho.match(/^\/v3\/gn\/pix\/(\w+)$/) ?? [], [, visto] = caminho.match(/^\/v2\/gn\/pix\/enviados\/id-envio\/(\w+)$/) ?? [];
    if (cob && metodo === "PUT") {
      if (!/^[a-zA-Z0-9]{26,35}$/.test(cob)) return erro(400, "txid_invalido");
      if (f.cobs.has(cob)) return erro(409, "txid_duplicado");
      if (!f.chaves.includes(corpo.chave)) return erro(400, "chave_invalida");
      const c = { txid: cob, status: "ATIVA", calendario: corpo.calendario, valor: corpo.valor, chave: corpo.chave, pixCopiaECola: `00020101FALSO${cob}` }; f.cobs.set(cob, c); return { status: 201, corpo: c };
    }
    if (cob && metodo === "PATCH") { Object.assign(f.cobs.get(cob), corpo); return { status: 200, corpo: f.cobs.get(cob) }; }
    if (cob) return f.cobs.has(cob) ? { status: 200, corpo: f.cobs.get(cob) } : erro(404, "cobranca_nao_encontrada");
    if (envio) {
      if (!/^[a-zA-Z0-9]{1,35}$/.test(envio)) return erro(400, "id_envio_invalido");
      if (f.envios.has(envio)) return erro(409, "id_envio_duplicado");
      const status = f.resultado(corpo); if (status.nome) return erro(status.status, status.nome);
      f.envios.set(envio, { idEnvio: envio, endToEndId: `E${envio}`, valor: corpo.valor, chave: corpo.pagador.chave, status, favorecido: corpo.favorecido, horario: { solicitacao: "2026-12-25T12:00:00.000Z", ...(status === "REALIZADO" && { liquidacao: "2026-12-25T12:00:01.000Z" }) } });
      if (status !== "NAO_REALIZADO") f.debitos.push({ envio, valor: corpo.valor });
      return { status: 201, corpo: { idEnvio: envio, e2eId: `E${envio}`, valor: corpo.valor, horario: { solicitacao: "2026-12-25T12:00:00.000Z" }, status: "EM_PROCESSAMENTO" } };
    }
    if (visto) return f.envios.has(visto) ? { status: 200, corpo: f.envios.get(visto) } : erro(404, "pix_nao_encontrado");
    if (caminho.startsWith("/v2/webhook/") && metodo === "PUT") { f.webhook = corpo.webhookUrl; return { status: 201, corpo: { webhookUrl: corpo.webhookUrl } }; }
    if (caminho.split("?")[0] === "/v2/gn/saldo") return { status: 200, corpo: { saldo: f.saldo, ...(caminho.endsWith("bloqueios=true") && { bloqueios: f.bloqueios ?? { judicial: "0.00", med: "0.00", total: "0.00" } }) } };
    return erro(404, "nao_existe");
  }
  const servidor = createServer({ key: certs.key, cert: certs.cert, ca: certs.ca, requestCert: true, rejectUnauthorized: true }, (req, res) => {
    const partes = []; req.on("data", (d) => partes.push(d)).on("end", () => {
      const bruto = Buffer.concat(partes).toString(), p = { metodo: req.method, caminho: req.url, corpo: bruto ? JSON.parse(bruto) : null, auth: req.headers.authorization };
      f.pedidos.push(`${p.metodo} ${p.caminho}`); const d = f.defeito?.(p);
      if (d === "cair-antes") return req.socket.destroy();
      if (d?.status) return res.writeHead(d.status, { "content-type": "application/json" }).end(d.html ?? JSON.stringify({ nome: d.nome, mensagem: "x" }));
      let { status, corpo } = responder(p);
      if (d === "cair-depois") return req.socket.destroy();
      if (d === "demorar") return; // recebeu, fez e nunca respondeu
      if (d === "504") return res.writeHead(504, { "content-type": "text/html" }).end("<h1>Gateway Time-out</h1>");
      if (d?.mentir) corpo = d.mentir(structuredClone(corpo));
      const texto = JSON.stringify(corpo);
      if (d === "meio") { res.writeHead(status, { "content-length": texto.length }); res.write(texto.slice(0, 5)); return setTimeout(() => req.socket.destroy(), 5); }
      res.writeHead(status, { "content-type": "application/json" }).end(texto);
    });
  });
  servidor.on("tlsClientError", () => {});
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  /** A empresa pagou o código. */
  f.pagar = (txid, valor) => { const c = f.cobs.get(txid); Object.assign(c, { status: "CONCLUIDA", pix: [{ endToEndId: `E${txid}`, txid, valor: valor ?? c.valor.original, horario: "2026-12-25T12:00:00.000Z" }] }); };
  f.opcoes = { endereco: `https://127.0.0.1:${servidor.address().port}`, ca: certs.ca, tempoMs: 700 };
  f.credencial = { ambiente: "teste", ...CLIENTE, certificado: certs.p12, chavePix: CHAVE, segredoDoAviso: "segredo-do-aviso-marcado" };
  f.descer = () => new Promise((r) => { servidor.close(r); servidor.closeAllConnections(); });
  return f;
}
