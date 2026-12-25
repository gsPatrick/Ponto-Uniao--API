/** Confere o Cloudflare R2 do .env: grava, lê, compara e apaga um arquivo de teste. Uso: npm run arquivos:teste. Nunca mostra segredo. */
import { randomBytes, randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
import { criarR2 } from "../src/providers/armazenamento/r2.js";
import { cifrar, decifrar } from "../src/utils/cripto.js";

const NOMES = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"];
const AJUDA = {
  NoSuchBucket: "O bucket não existe nesta conta. Confira R2_BUCKET_NAME e R2_ACCOUNT_ID. Se ele foi criado com jurisdição (UE, por exemplo), preencha R2_ENDPOINT.",
  InvalidAccessKeyId: "A chave não existe. Confira R2_ACCESS_KEY_ID.", SignatureDoesNotMatch: "O segredo não combina com a chave. Copie R2_SECRET_ACCESS_KEY de novo, inteiro.",
  AccessDenied: "A chave não pode mexer neste bucket. No token, escolha Object Read & Write e inclua o bucket.", Unauthorized: "A chave foi recusada. Confira R2_ACCESS_KEY_ID e R2_SECRET_ACCESS_KEY.",
  ENOTFOUND: "O endereço não existe. Confira R2_ACCOUNT_ID.", demorou: "O R2 não respondeu a tempo. Confira a internet deste computador.", ECONNREFUSED: "Não conectou. Confira a internet ou o firewall.",
  EPROTO: "A conexão segura foi recusada. Confira R2_ACCOUNT_ID.", ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE: "A conexão segura foi recusada. Confira R2_ACCOUNT_ID.",
};
const porStatus = { 401: AJUDA.Unauthorized, 403: AJUDA.AccessDenied };
const faltam = NOMES.filter((n) => !env[n]);
if (faltam.length) { console.error(`Falta preencher no .env: ${faltam.join(", ")}`); process.exitCode = 1; } else {
  const r2 = criarR2(env), id = randomUUID(), conteudo = randomBytes(64 * 1024);
  let passo = "gravar";
  try {
    await r2.guardar(id, cifrar(conteudo)); console.log("Gravou.");
    passo = "ler"; if (!decifrar(await r2.ler(id)).equals(conteudo)) throw Object.assign(new Error(), { code: "diferente" }); console.log("Leu, e o conteúdo é o mesmo.");
    passo = "apagar"; await r2.apagar(id);
    if (await r2.ver(id)) throw Object.assign(new Error(), { code: "ainda-la" }); console.log("Apagou.");
    console.log(env.ARQUIVOS_MODO === "r2" ? "Tudo certo: a API já usa o R2." : "Tudo certo. Para a API usar o R2, ponha ARQUIVOS_MODO=r2 no .env.");
  } catch (e) {
    console.error(`Não deu certo ao ${passo}. ${AJUDA[e.code] ?? porStatus[e.status] ?? "Veja o código abaixo."}\n(${e.code}${e.status ? `, ${e.status}` : ""})`); process.exitCode = 1;
    if (passo !== "gravar") await r2.apagar(id).catch(() => {});
  } finally { r2.fechar(); }
}
