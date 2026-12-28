// Guarda no .env a chave do R2, pedida em uma janela do Mac, sem mostrar nenhum valor.
// Uso: node scripts/guardar-chave-r2.js <account id>
// O Access Key ID é o id do token e o Secret Access Key é o SHA-256 do "Token value": https://developers.cloudflare.com/r2/api/tokens/
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const conta = process.argv[2];
const arquivo = process.argv[3] || fileURLToPath(new URL("../.env", import.meta.url));
if (!/^[0-9a-f]{32}$/.test(conta || "")) {
  console.error("Uso: node scripts/guardar-chave-r2.js <account id>");
  process.exit(1);
}

function perguntar(nome, formato) {
  let aviso = "";
  for (;;) {
    let resposta;
    try {
      resposta = execFileSync("osascript", [
        "-e", "on run argv",
        "-e", "activate",
        "-e", 'set r to display dialog (item 1 of argv) default answer "" with hidden answer with title "Ponto União: chave do R2" buttons {"Cancelar", "Guardar"} default button "Guardar" cancel button "Cancelar"',
        "-e", "return text returned of r",
        "-e", "end run",
        `${aviso}Cole aqui o ${nome} e clique em Guardar.`,
      ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      console.error("Cancelado. Nada foi gravado.");
      process.exit(1);
    }
    if (formato.test(resposta)) return resposta;
    aviso = `Não parece ser o ${nome}.\n\n`;
  }
}

/** O id do token, ou null se a Cloudflare não responder com ele. */
async function idDoToken(token) {
  for (const caminho of [`accounts/${conta}/tokens/verify`, "user/tokens/verify"]) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/${caminho}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const id = (await r?.json().catch(() => null))?.result?.id;
    if (id) return id;
  }
  return null;
}

const token = perguntar("Token value, que começa com cf,", /^cf[a-z]*_[A-Za-z0-9_-]{30,}$/);
const valores = {
  R2_ACCOUNT_ID: conta,
  R2_ACCESS_KEY_ID: (await idDoToken(token)) ?? perguntar("Access Key ID, de 32 caracteres,", /^[0-9a-f]{32}$/),
  R2_SECRET_ACCESS_KEY: createHash("sha256").update(token).digest("hex"),
  R2_BUCKET_NAME: "ponto-uniao-arquivos",
};

let env = existsSync(arquivo) ? readFileSync(arquivo, "utf8") : "";
for (const [nome, valor] of Object.entries(valores)) {
  env = env.replace(new RegExp(`^${nome}=.*(\\r?\\n|$)`, "gm"), "");
  if (env && !env.endsWith("\n")) env += "\n";
  env += `${nome}=${valor}\n`;
}
writeFileSync(arquivo, env, { mode: 0o600 });
chmodSync(arquivo, 0o600);
console.log("Chave do R2 guardada no .env.");
