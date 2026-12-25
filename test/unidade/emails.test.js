import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { EXEMPLOS_EMAIL, EXTREMOS_EMAIL } from "../../src/templates/email/exemplos.js";
import { montarEmail } from "../../src/utils/email-html.js";

const TODOS = [...EXEMPLOS_EMAIL, ...EXTREMOS_EMAIL];
test("todo template tem exemplo e sai completo, em HTML e em texto", () => {
  const nomes = readdirSync(new URL("../../src/templates/email/", import.meta.url)).filter((f) => f.endsWith(".html") && !f.startsWith("_")).map((f) => f.slice(0, -5));
  assert.deepEqual(nomes.filter((n) => !TODOS.some((x) => x.modelo === n)), []);
  for (const x of TODOS) {
    const { assunto, texto, html } = montarEmail(x.modelo, x.dados);
    assert(assunto && texto.length > 60, x.modelo);
    for (const t of [assunto, texto, html]) assert(!/\{\{|\}\}|undefined|\[object|null/.test(t), x.modelo);
    assert(!/<(linha|botao|nota|codigo|valor|lista|item|assunto)\b/.test(html), `${x.modelo}: etiqueta sem virar HTML`);
    assert(!/<[a-z]/.test(texto), x.modelo);
    assert(Buffer.byteLength(html) < 100 * 1024, `${x.modelo}: o Gmail corta acima de 102 KB`);
  }
});
test("o que a pessoa escreve não vira HTML nem etiqueta nossa", () => {
  const { html, assunto } = montarEmail("convite-gestor", { area: "empresa", empresa: '<img src=x onerror=1>{{link}}<botao href="x">', nome: "Ana\nBcc: x@x.com", dias: 7, link: "https://a.b/c?g=1&h=2" });
  assert(!html.includes("<img src=x") && !html.includes("<botao")); assert(html.includes("&lt;img")); assert(html.includes("g=1&amp;h=2")); assert(!/[\r\n]/.test(assunto));
});
test("valor e data chegam inteiros", () => {
  const { html, texto } = montarEmail("pix-enviado", { valor: "R$ 486,00", data: "24 de dezembro", chave: "x" });
  assert(html.includes(">R$&nbsp;486,00</span>") && html.includes(">24 de&nbsp;dezembro</span>")); assert(texto.includes("R$ 486,00"));
});
test("código não aparece no assunto nem na prévia; dado que falta é erro", () => {
  for (const m of ["codigo-cadastro", "codigo-senha", "codigo-entrar", "codigo-contato"]) {
    const { assunto, texto, html } = montarEmail(m, { codigo: "482913", minutos: 10 });
    assert(!assunto.includes("482913")); assert.match(texto, /\b482913\b/); assert.equal(html.split("482913").length, 2); assert(!/href="[^"]*entrar/.test(html), "e-mail de código não leva a tela de entrar");
  }
  assert.throws(() => montarEmail("pix-enviado", { valor: "R$ 1,00" }), /sem o dado/);
});
