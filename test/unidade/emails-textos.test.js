/** Os textos dos e-mails que a equipe troca: os aprovados continuam iguais, e nada do que se digita tira o código, o link ou vira HTML. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { EMAILS, TEXTOS_EMAIL } from "../../src/config/conteudo/emails.js";
import { EXEMPLOS_EMAIL, EXTREMOS_EMAIL } from "../../src/templates/email/exemplos.js";
import { montarEmail } from "../../src/utils/email-html.js";

const PASTA = new URL("../../src/templates/email/", import.meta.url), TODOS = [...EXEMPLOS_EMAIL, ...EXTREMOS_EMAIL], CODIGO = { codigo: "482913", minutos: 10 };
const lido = (html) => html.replace(/<(style|title)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#847;|&zwnj;/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const template = (modelo) => readFileSync(new URL(`${modelo === "moldura" ? "_base" : modelo}.html`, PASTA), "utf8");
const trocar = (modelo, novos) => ({ ...TEXTOS_EMAIL, [modelo]: { ...TEXTOS_EMAIL[modelo], ...novos } });

test("os textos aprovados são os iniciais, palavra por palavra", () => {
  const aprovados = JSON.parse(readFileSync(new URL("./emails-aprovados.json", import.meta.url), "utf8")), vistos = new Set();
  for (const x of TODOS) {
    if (x.dados.faturas?.length) continue; // as 40 unidades são só dados
    const nome = `${x.modelo}: ${[x.quando, x.extra].filter(Boolean).join(", ")}`, certo = aprovados[nome]; if (!certo) continue; // situação nova de um texto que já existia
    const { assunto, texto, html } = montarEmail(x.modelo, x.dados); vistos.add(nome);
    assert.deepEqual({ assunto, texto: texto.replace(/https?:\/\/\S+/g, "(link)"), html: lido(html) }, certo, nome);
  }
  assert.deepEqual([...vistos].toSorted(), Object.keys(aprovados).toSorted());
});
test("cada texto do painel tem lugar no template, e nenhum texto ficou fixo nele", () => {
  assert.deepEqual(Object.keys(EMAILS).toSorted(), readdirSync(PASTA).filter((f) => f.endsWith(".html")).map((f) => (f === "_base.html" ? "moldura" : f.slice(0, -5))).toSorted());
  for (const [modelo, { partes }] of Object.entries(EMAILS)) {
    const t = template(modelo), lugares = [...new Set([...t.matchAll(/\[\[(\w+)/g)].map((m) => m[1]))];
    assert.deepEqual(lugares.toSorted(), partes.map(([campo]) => campo).filter((c) => modelo === "moldura" || !["assunto", "previa", "motivo"].includes(c)).toSorted(), modelo);
    const fixo = t.replace(/<!--[\s\S]*?-->|<style>[\s\S]*?<\/style>/g, "").replace(/nome="([^"]*)"/g, "$1").replace(/\[\[[^\]]*\]\]|\{\{\{?[^}]*\}?\}\}|<[^>]*>|&nbsp;|·/g, "").trim();
    assert.equal(fixo, modelo === "moldura" ? "ponto união" : "", `${modelo}: texto fora do painel`);
  }
});
test("todo {dado} oferecido existe em todos os e-mails daquele modelo", () => {
  const cheios = Object.fromEntries(Object.entries(EMAILS).map(([m, { chaves = [], partes }]) => [m, Object.fromEntries(partes.map(([campo, , , x = {}]) => [campo, `Oi ${[...chaves, ...(x.chaves ?? [])].map((k) => `{${k}}`).join(" ")}`]))]));
  for (const x of TODOS) { const { assunto, texto, html } = montarEmail(x.modelo, x.dados, { textos: cheios, contato: "pelo telefone" }); assert.ok(assunto.startsWith("Oi"), x.modelo); for (const t of [assunto, texto, html]) assert.doesNotMatch(t, /\[\[|\]\]|undefined|(?<!\{)\{[a-z]+\}(?!\})/i, x.modelo); }
});
test("o que o Admin digita sai como texto: nem HTML, nem {{dado}}, nem [[campo]], nem linha nova no assunto", () => {
  const ruim = '<img src=x onerror=1> $& $1 [[nota]] <botao href="http://x.y">oi</botao> & "aspas"';
  const { assunto, texto, html } = montarEmail("codigo-cadastro", CODIGO, { textos: trocar("codigo-cadastro", { assunto: `Oi\r\nBcc: x@y.z ${ruim}`, abertura: ruim, nota: ruim }) });
  assert.doesNotMatch(assunto, /[\r\n]|482913/); assert.doesNotMatch(html, /<img src=x|<botao|href="http:\/\/x\.y"/); assert.match(html, /&lt;img src=x onerror=1&gt; \$&amp; \$1/); assert.equal(html.split("482913").length, 2, "só no lugar do código"); assert.equal(texto.split("482913").length, 2);
});
test("texto vazio, sem o dado que ele precisa ou que nem existe nunca tira o código, a validade nem o link", () => {
  const nada = (modelo) => Object.fromEntries(Object.keys(TEXTOS_EMAIL[modelo]).map((k) => [k, ""]));
  for (const novos of [nada("codigo-senha"), {}, { validade: "Vale por pouco tempo." }, { assunto: null, validade: 7 }, { assunto: "Use {codigo}" }]) for (const m of ["codigo-senha", "codigo-entrar", "codigo-cadastro", "codigo-contato"]) {
    const { assunto, texto } = montarEmail(m, CODIGO, { textos: { [m]: novos }, contato: "" }); assert.equal(assunto, TEXTOS_EMAIL[m].assunto); assert.match(texto, /\b482913\b/); assert.match(texto, /10 minutos/);
  }
  const senha = montarEmail("senha-mudou", {}, { textos: { "senha-mudou": nada("senha-mudou") } }); assert.match(senha.html, /entrar\?etapa=esqueci"[^>]*>Criar outra senha</);
  const convite = montarEmail("convite-gestor", { area: "empresa", empresa: "Loja", nome: "Rui", dias: 7, link: "https://a.b/convite?g=1" }, { textos: { "convite-gestor": { ...nada("convite-gestor"), abertura: "Venha." } } }); assert.match(convite.html, /href="https:\/\/a\.b\/convite\?g=1"/); assert.match(convite.html, /<b>Loja<\/b>/);
});
test("parágrafo vazio some inteiro; contato só aparece no rodapé quando existe", () => {
  const inteiro = montarEmail("cadastro-aprovado", { nome: "Ana" }), sem = montarEmail("cadastro-aprovado", { nome: "Ana" }, { textos: trocar("cadastro-aprovado", { autonomoItem1: "", autonomoItem2: "", autonomoItem3: "" }) });
  assert.match(inteiro.texto, /- Reserve/); assert.doesNotMatch(sem.texto, /^- /m); assert.doesNotMatch(sem.html, /border-radius:5px/, "a lista vazia não deixa bolinha");
  const um = montarEmail("codigo-senha", CODIGO), com = montarEmail("codigo-senha", CODIGO, { contato: "pelo WhatsApp (11) 98765-4321" });
  for (const t of [um.html, um.texto]) assert.doesNotMatch(t, /Precisa de ajuda/); for (const t of [com.html, com.texto]) assert.match(t, /Precisa de ajuda\? Fale com o suporte pelo WhatsApp \(11\) 98765-4321\./);
});
