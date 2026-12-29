/** Servidor de envio próprio, na rede interna: sem usuário, sem TLS e com a assinatura do domínio. */
import assert from "node:assert/strict";
import { createPublicKey, createHash, createVerify, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:net";
import { test } from "node:test";
import { criarSmtp, interno } from "../../../src/providers/email/smtp.js";

test("só nome sem ponto é interno: servidor da internet continua exigindo TLS", () => {
  for (const h of ["localhost", "127.0.0.1", "sistema_email", "postfix"]) assert.equal(interno(h), true, h);
  for (const h of ["smtp.gmail.com", "189.0.0.1", "mail.pontouniao.com", ""]) assert.equal(interno(h), false, h);
});
test("a mensagem sai assinada, e a assinatura confere com a chave pública", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  let carta = "", lendo = false;
  const servidor = createServer((s) => { s.write("220 oi\r\n"); s.on("data", (d) => {
    const t = d.toString("latin1");
    if (lendo) { carta += t; if (carta.endsWith("\r\n.\r\n")) { lendo = false; carta = carta.slice(0, -3); s.write("250 ok\r\n"); } return; }
    if (/^EHLO/i.test(t)) s.write("250-oi\r\n250 STARTTLS\r\n"); else if (/^DATA/i.test(t)) { lendo = true; s.write("354 manda\r\n"); } else s.write("250 ok\r\n");
  }); s.on("error", () => {}); });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  const smtp = criarSmtp({ host: "127.0.0.1", porta: servidor.address().port, remetente: "Ponto União <nao-responda@site.exemplo>", dkim: { chave: Buffer.from(privateKey).toString("base64"), seletor: "pu1" } });
  await smtp.enviar({ id: "1", para: "ana@exemplo.com", assunto: "Olá", texto: "Oi, Ana.", html: "<p>Oi, Ana.</p>" }); smtp.fechar(); servidor.close();
  const [topo, ...resto] = carta.split("\r\n\r\n"), corpo = `${resto.join("\r\n\r\n").replace(/[ \t]+/g, " ").replace(/ \r\n/g, "\r\n").replace(/(\r\n)*$/, "")}\r\n`;
  const linhas = topo.replace(/\r\n[ \t]+/g, " ").split("\r\n"), assina = linhas.find((l) => /^DKIM-Signature:/i.test(l)), campo = (n) => assina.match(new RegExp(`[; ]${n}=([^;]+)`))[1].replace(/\s/g, "");
  assert.equal(campo("d"), "site.exemplo"); assert.equal(campo("s"), "pu1"); assert.equal(campo("bh"), createHash("sha256").update(corpo, "latin1").digest("base64"));
  const curta = (l) => { const i = l.indexOf(":"); return `${l.slice(0, i).toLowerCase()}:${l.slice(i + 1).replace(/\s+/g, " ").trim()}`; };
  const base = [...campo("h").split(":").map((n) => linhas.find((l) => l.toLowerCase().startsWith(`${n.toLowerCase()}:`))).filter(Boolean).map(curta), curta(assina.replace(/([; ]b=)[^;]*$/, "$1"))].join("\r\n");
  assert.equal(createVerify("RSA-SHA256").update(base, "latin1").verify(createPublicKey(publicKey), campo("b"), "base64"), true);
});
