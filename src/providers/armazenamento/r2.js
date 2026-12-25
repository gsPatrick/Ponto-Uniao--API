/**
 * Cloudflare R2, pela API compatível com S3. Guarda e devolve os bytes como recebeu, já cifrados.
 * Configuração conferida em 25/12/2026: https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/ e /r2/api/s3/api/
 */
import { createHash } from "node:crypto";
import { addAbortSignal } from "node:stream";
import { setTimeout as dormir } from "node:timers/promises";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const DA_REDE = new Set(["ECONNRESET", "ECONNREFUSED", "ECONNABORTED", "ETIMEDOUT", "EPIPE", "EAI_AGAIN", "ENOTFOUND", "ERR_STREAM_PREMATURE_CLOSE", "pela-metade", "demorou"]);
const passageiro = (e) => e.status >= 500 || e.status === 429 || e.status === 408 || DA_REDE.has(e.code);
/** HeadObject não traz corpo: sem isto, chave recusada apareceria como "Unknown". */
const SEM_CORPO = { 401: "Unauthorized", 403: "AccessDenied" };
/** Só código e status saem daqui: a mensagem da biblioteca pode trazer o endereço e a chave. */
function traduzir(e, demorou) {
  const status = e.$metadata?.httpStatusCode, nome = !e.name || /^(Error|Unknown|UnknownError)$/.test(e.name) ? SEM_CORPO[status] : e.name;
  if (status === 404 && nome !== "NoSuchBucket") return Object.assign(new Error("não existe"), { code: "sem-arquivo", status });
  return Object.assign(new Error("o R2 falhou"), { code: demorou ? "demorou" : e.code ?? nome ?? "desconhecido", status });
}
async function corpo(r, sinal) {
  const partes = [];
  for await (const p of addAbortSignal(sinal, r.Body)) partes.push(p);
  const bytes = Buffer.concat(partes);
  if (r.ContentLength !== undefined && bytes.length !== r.ContentLength) throw Object.assign(new Error("veio pela metade"), { code: "pela-metade" });
  return bytes;
}
export function criarR2({ R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME: Bucket, R2_ENDPOINT }, { espera = 10_000, pausas = [300, 900], paciencia = 20_000 } = {}) {
  const cliente = new S3Client({
    region: "auto", endpoint: R2_ENDPOINT || `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, forcePathStyle: true,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    // O R2 não documenta os cabeçalhos de checksum que a biblioteca manda sozinha. Na ida vai Content-MD5, que ele confere; na volta, a cifra acusa qualquer byte trocado.
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 1, // quem repete é `pedir`, que também cobre o corpo da resposta
  });
  /** Repete só o que é passageiro. Todas as ações podem repetir sem fazer duas vezes. */
  async function pedir(comando, lerCorpo = (r) => r) {
    const inicio = Date.now();
    for (let vez = 0; ; vez++) {
      const sinal = AbortSignal.timeout(espera);
      try { return await lerCorpo(await cliente.send(comando(), { abortSignal: sinal }), sinal); } catch (bruto) {
        const e = traduzir(bruto, sinal.aborted);
        if (vez >= pausas.length || !passageiro(e) || Date.now() - inicio > paciencia) throw e;
        await dormir(pausas[vez] * (0.5 + Math.random()));
      }
    }
  }
  return {
    guardar: (Key, Body) => pedir(() => new PutObjectCommand({ Bucket, Key, Body, ContentLength: Body.length, ContentType: "application/octet-stream", ContentMD5: createHash("md5").update(Body).digest("base64") })).then(() => {}),
    ler: (Key) => pedir(() => new GetObjectCommand({ Bucket, Key }), corpo),
    apagar: (Key) => pedir(() => new DeleteObjectCommand({ Bucket, Key })).then(() => {}, (e) => { if (e.code !== "sem-arquivo") throw e; }),
    /** Tamanho e MD5 do que está lá, ou null. Usado na mudança da pasta local para o R2. */
    ver: (Key) => pedir(() => new HeadObjectCommand({ Bucket, Key })).then((r) => ({ tamanho: r.ContentLength, md5: r.ETag?.replaceAll('"', "") }), (e) => { if (e.code !== "sem-arquivo") throw e; return null; }),
    fechar: () => cliente.destroy(),
  };
}
