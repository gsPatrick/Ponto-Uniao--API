/**
 * Contato, empresa e exemplo não podem voltar para o código: tudo isso o Admin troca no painel.
 * A lista do que ainda existe só pode diminuir. Arrumou um? Baixe o número aqui. Apareceu outro? Leia de `conteudoAtual()`.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const RAIZ = new URL("../../src/", import.meta.url);
const PROCURA = {
  whatsapp: /wa\.me|api\.whatsapp|whatsapp:\/\//gi, telefone: /\(\d{2}\)\s?\d{4,5}-?\d{4}|\b0800[ -]?\d{3}/g, ligacao: /["'`](?:tel|sms):/g, email: /["'`]mailto:|[\w.+-]+@[\w-]+\.[a-z]{2,}/gi,
  cnpj: /\b[A-Z\d]{2}\.[A-Z\d]{3}\.[A-Z\d]{3}\/[A-Z\d]{4}-\d{2}\b/g, exemplo: /\(00\)|a definir|exemplo\.com|n[úu]mero de exemplo/gi, taxa: /(?<!\d)10\s?%|dez por cento/gi, nomeDaTaxa: /Taxa do Ponto União/g,
};
/** arquivo: { o que: quantos }, com o motivo. */
const AINDA = JSON.parse(readFileSync(new URL("./fixos.json", import.meta.url), "utf8"));
const semComentario = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/<!--[\s\S]*?-->/g, "");
function achados() {
  const tudo = {};
  for (const f of readdirSync(RAIZ, { recursive: true }).filter((n) => /\.(js|html)$/.test(n))) {
    const t = semComentario(readFileSync(new URL(f, RAIZ), "utf8"));
    for (const [nome, r] of Object.entries(PROCURA)) { const n = t.match(r)?.length; if (n) (tudo[f] ??= {})[nome] = n; }
  }
  return tudo;
}
test("nenhum contato, documento, exemplo ou taxa novo fixo no código", () => assert.deepEqual(achados(), AINDA, "número maior: leia do painel. Menor: ótimo, baixe em test/unidade/fixos.json"));
