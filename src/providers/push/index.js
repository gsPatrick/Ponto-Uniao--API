/**
 * Avisos no aparelho, sem biblioteca. O conteúdo vai cifrado para o aparelho (RFC 8291) e assinado
 * pela chave do Ponto União (VAPID, RFC 8292): o serviço do navegador só repassa, não lê.
 */
import { createCipheriv, createECDH, createHash, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { env } from "../../config/env.js";
import { buscar } from "../../utils/http.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";

const SERVICOS = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/;
const MEIO_DIA_SEG = 12 * 3600, BLOCO = 4096, MAXIMO_BYTES = 3000, ESPERA_MS = 8000;
/** Na carga, o pedido é montado e cifrado como sempre, mas não sai do computador. */
const mandarPara = (...pedido) => (env.teste && env.ENVIO_FINGIDO_MS ? esperar(env.ENVIO_FINGIDO_MS, { ok: true, status: 201 }) : buscar(...pedido));
const b64 = (x) => Buffer.from(x).toString("base64url");
const bruto = (s) => Buffer.from(String(s), "base64url");
const derivar = (chave, sal, info, tamanho) => Buffer.from(hkdfSync("sha256", chave, sal, info, tamanho));

let par = env.VAPID_PUBLICA && env.VAPID_PRIVADA ? { publica: env.VAPID_PUBLICA, privada: env.VAPID_PRIVADA } : null;
/** Sem as chaves, os avisos no aparelho ficam desligados. */
export const chavePublica = () => par?.publica ?? null;
/** Só nos testes: um par temporário. */
export const usarChaves = (novo) => { par = novo; };

/** O endereço vem do navegador e o servidor faz pedido para ele: só passa serviço conhecido, por https. */
export function inscricaoValida({ endpoint, p256dh, auth }) {
  try {
    const url = new URL(endpoint);
    const ponto = bruto(p256dh);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && SERVICOS.test(url.hostname) && endpoint.length < 1024
      && ponto.length === 65 && ponto[0] === 4 && bruto(auth).length === 16;
  } catch { return false; }
}

function cifrarPara(texto, { p256dh, auth }) {
  const sal = randomBytes(16);
  const deles = bruto(p256dh);
  const curva = createECDH("prime256v1");
  const nossa = curva.generateKeys();
  const base = derivar(curva.computeSecret(deles), bruto(auth), Buffer.concat([Buffer.from("WebPush: info\0"), deles, nossa]), 32);
  const c = createCipheriv("aes-128-gcm", derivar(base, sal, "Content-Encoding: aes128gcm\0", 16), derivar(base, sal, "Content-Encoding: nonce\0", 12));
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(BLOCO);
  return Buffer.concat([sal, tamanho, Buffer.from([nossa.length]), nossa, c.update(Buffer.concat([Buffer.from(texto), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}
function assinatura(endpoint) {
  const p = bruto(par.publica);
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: b64(p.subarray(1, 33)), y: b64(p.subarray(33)), d: par.privada } });
  const topo = b64(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const corpo = b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(agora() / 1000) + MEIO_DIA_SEG, sub: env.VAPID_CONTATO || "https://example.com" }));
  return `${topo}.${corpo}.${b64(sign("sha256", Buffer.from(`${topo}.${corpo}`), { key, dsaEncoding: "ieee-p1363" }))}`;
}

/** "enviado"; "sumiu": o aparelho saiu, apagar a inscrição; "falhou": tentar mais tarde. `ttl`: segundos que o serviço guarda com o aparelho desligado. */
export async function enviarPush(inscricao, mensagem, { ttl = MEIO_DIA_SEG } = {}) {
  const texto = JSON.stringify(mensagem);
  if (!par || !inscricaoValida(inscricao) || Buffer.byteLength(texto) > MAXIMO_BYTES) return "falhou";
  try {
    const res = await mandarPara(inscricao.endpoint, {
      method: "POST", redirect: "error", espera: ESPERA_MS, body: cifrarPara(texto, inscricao),
      headers: {
        Authorization: `vapid t=${assinatura(inscricao.endpoint)}, k=${par.publica}`, "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", TTL: String(ttl),
        Urgency: mensagem.ponto?.urgent ? "high" : "normal",
        // O serviço junta os que têm o mesmo Topic: o resumo da etiqueta inteira não confunde duas missões.
        Topic: createHash("sha256").update(mensagem.notification.tag).digest("base64url").slice(0, 32),
      },
    });
    await res.body?.cancel();
    if (res.ok) return "enviado";
    if (res.status === 404 || res.status === 410) return "sumiu";
    log.warn({ status: res.status }, "o serviço de push recusou um aviso");
  } catch (e) { log.warn({ motivo: e.name }, "um aviso não saiu"); }
  return "falhou";
}
