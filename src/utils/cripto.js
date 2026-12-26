import { channel } from "node:diagnostics_channel";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { env } from "../config/env.js";
import { log } from "./log.js";

const DADOS = Buffer.from(env.CHAVE_DADOS, "base64");
const BUSCA = Buffer.from(env.CHAVE_BUSCA, "base64");
const [IV, TAG] = [12, 16];

/** AES-256-GCM: ninguém lê nem altera sem a chave. Formato: iv + tag + conteúdo. */
export function cifrar(conteudo) {
  const iv = randomBytes(IV);
  const c = createCipheriv("aes-256-gcm", DADOS, iv);
  const corpo = Buffer.concat([c.update(conteudo), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corpo]);
}
export function decifrar(pacote) {
  const d = createDecipheriv("aes-256-gcm", DADOS, pacote.subarray(0, IV));
  d.setAuthTag(pacote.subarray(IV, IV + TAG));
  return Buffer.concat([d.update(pacote.subarray(IV + TAG)), d.final()]);
}
export const cifrarTexto = (v) => (v == null || v === "" ? null : cifrar(Buffer.from(String(v), "utf8")));
export const decifrarTexto = (v) => (v == null ? "" : decifrar(v).toString("utf8"));

/** Índice embaralhado: acha CPF repetido sem guardar o número aberto. */
export const indice = (v) => createHmac("sha256", BUSCA).update(v).digest("hex");
/** Só para convites: sai de CHAVE_DADOS, mas não serve para abrir nada do que ela cifra. */
const CONVITE = Buffer.from(hkdfSync("sha256", DADOS, "", "ponto-uniao:convite-de-gestor:v1", 32));
/** O código do endereço do convite. A mesma dupla dá sempre o mesmo código, então o banco guarda só o resumo. `envio` muda a cada reenvio. */
export const codigoDoConvite = (id, envio) => createHmac("sha256", CONVITE).update(`${id}:${envio}`).digest("base64url");
/** Para segredos longos e aleatórios (sessão, convite). */
export const resumo = (v) => createHash("sha256").update(v).digest("hex");
export const segredo = () => randomBytes(32).toString("base64url");
export const seisNumeros = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 }; // Argon2id, mínimo do OWASP
export const guardarSenha = (senha) => hash(senha, ARGON);
const FALSA = await hash(segredo(), ARGON);
/** Avisa que uma senha foi conferida, sem dizer qual nem de quem. Os testes contam por aqui, e não pelo relógio. */
export const conferencias = channel("ponto-uniao:senha-conferida");
/** Sem conta, confere contra uma senha falsa: a demora é a mesma. */
export async function conferirSenha(guardada, senha) {
  conferencias.publish(null);
  try { return (await verify(guardada || FALSA, senha)) && !!guardada; } catch (e) {
    if (e.code !== "InvalidArg") throw e;
    // O que está no banco não é uma senha guardada: ninguém entra com ela, e a pessoa pode criar outra.
    log.error("senha guardada em formato inválido"); await verify(FALSA, senha); return false;
  }
}
