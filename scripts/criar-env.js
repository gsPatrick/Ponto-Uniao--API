/** Cria .env e .env.test com chaves novas. Nunca mexe em arquivo que já existe. */
import { createECDH, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";

const chave = () => randomBytes(32).toString("base64");
const par = () => { const c = createECDH("prime256v1"); return { VAPID_PUBLICA: c.generateKeys("base64url"), VAPID_PRIVADA: Buffer.from(c.getPrivateKey("hex").padStart(64, "0"), "hex").toString("base64url") }; };
const criar = (arquivo, banco, extras = {}) => {
  if (existsSync(arquivo)) return console.log(`${arquivo} já existe: nada mudou.`);
  const trocas = { CHAVE_DADOS: chave(), CHAVE_BUSCA: chave(), ...par(), DATABASE_URL: `postgres://${userInfo().username}@localhost:5432/${banco}`, ...extras };
  const texto = readFileSync(".env.example", "utf8").replace(/^([A-Z_]+)=.*$/gm, (linha, nome) => (nome in trocas ? `${nome}=${trocas[nome]}` : linha));
  writeFileSync(arquivo, texto, { mode: 0o600 });
  console.log(`${arquivo} criado.`);
};
criar(".env", "ponto_uniao_dev");
criar(".env.test", "ponto_uniao_test", { NODE_ENV: "test", ARQUIVOS_PASTA: "./armazenamento/teste", LOG_NIVEL: "silent" });
