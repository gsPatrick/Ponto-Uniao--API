/** Um R2 de mentira, em 127.0.0.1. `falhar("lento", 2)` estraga as duas próximas respostas. Confere o que o R2 de verdade confere: assinatura presente e Content-MD5. */
import { createHash } from "node:crypto";
import { createServer } from "node:http";

const md5 = (b, f = "hex") => createHash("md5").update(b).digest(f);
export const CHAVES = { R2_ACCOUNT_ID: "0".repeat(32), R2_ACCESS_KEY_ID: "chave-de-teste", R2_SECRET_ACCESS_KEY: "segredo-que-nao-pode-aparecer", R2_BUCKET_NAME: "teste" };
export async function criarS3Falso() {
  const objetos = new Map(), pedidos = [], falhas = [];
  let fora = false;
  const erro = (res, status, codigo) => res.writeHead(status, { "content-type": "application/xml" }).end(`<?xml version="1.0"?><Error><Code>${codigo}</Code><Message>${codigo} em ${CHAVES.R2_ACCESS_KEY_ID}</Message></Error>`);
  const servidor = createServer(async (req, res) => {
    const partes = []; for await (const p of req) partes.push(p);
    const corpo = Buffer.concat(partes), [, bucket, id] = new URL(req.url, "http://x").pathname.split("/");
    pedidos.push({ metodo: req.method, bucket, id, cabecalhos: req.headers });
    const falha = fora ? "caido" : falhas.shift();
    if (falha === "caido") return req.socket.destroy();
    if (falha === "lento") return; // nunca responde
    if (typeof falha === "object") return erro(res, falha.status, falha.codigo);
    if (!/^AWS4-HMAC-SHA256 Credential=chave-de-teste\/\d{8}\/auto\/s3\/aws4_request/.test(req.headers.authorization ?? "")) return erro(res, 403, "SignatureDoesNotMatch");
    if (bucket !== CHAVES.R2_BUCKET_NAME) return erro(res, 404, "NoSuchBucket");
    if (req.method === "PUT") {
      if (req.headers["content-md5"] !== md5(corpo, "base64")) return erro(res, 400, "BadDigest");
      objetos.set(id, corpo);
      if (falha === "gravou-e-caiu") return req.socket.destroy();
      return res.writeHead(200, { etag: `"${md5(corpo)}"` }).end();
    }
    if (req.method === "DELETE") { objetos.delete(id); return res.writeHead(204).end(); }
    const o = objetos.get(id);
    if (!o) return req.method === "HEAD" ? res.writeHead(404).end() : erro(res, 404, "NoSuchKey");
    res.writeHead(200, { "content-length": o.length, etag: `"${md5(o)}"` });
    if (req.method === "HEAD") return res.end();
    if (falha === "metade") return res.write(o.subarray(0, o.length >> 1), () => res.destroy());
    if (falha === "metade-e-para") return res.write(o.subarray(0, o.length >> 1));
    res.end(o);
  });
  servidor.listen(0, "127.0.0.1"); await new Promise((r) => servidor.once("listening", r));
  return {
    objetos, pedidos, endereco: `http://127.0.0.1:${servidor.address().port}`,
    falhar: (tipo, vezes = 1) => falhas.push(...Array(vezes).fill(tipo)), cair: (sim) => { fora = sim; },
    zerar: () => { objetos.clear(); pedidos.length = 0; falhas.length = 0; fora = false; },
    fechar: () => new Promise((r) => { servidor.close(r); servidor.closeAllConnections(); }),
  };
}
