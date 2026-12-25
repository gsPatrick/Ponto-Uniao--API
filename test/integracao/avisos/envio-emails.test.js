import assert from "node:assert/strict";
import net from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { entregarEmails } from "../../../src/features/emails/emails-fila.service.js";
import { mandarEmail } from "../../../src/features/emails/emails.service.js";
import * as M from "../../../src/models/index.js";
import { enviados, simular } from "../../../src/providers/email/index.js";
import { criarSmtp, semVolta } from "../../../src/providers/email/smtp.js";
import { montarEmail } from "../../../src/utils/email-html.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { SENHA, codigoPara, contaNova, descer, limpar, navegador, subir } from "../../apoio/index.js";

const PARA = "ana@exemplo.com", CODIGO = { codigo: "482913", minutos: 10 };
const erro = (campos) => Object.assign(new Error(`550 <${PARA}> recusado`), campos);
const FORA = () => erro({ code: "ECONNECTION" }), NAO_EXISTE = () => erro({ code: "EENVELOPE", command: "RCPT TO", responseCode: 550 });
const unico = async () => { const l = await M.Email.findAll(); assert.equal(l.length, 1); return l[0]; };
before(subir); after(descer); beforeEach(limpar);

/** Um servidor SMTP de verdade, só que pequeno. `recusa(comando)` devolve a resposta de erro, se quiser. */
async function servidorSmtp(recusa = () => null) {
  const caixa = [], vistos = [], abertas = new Set();
  const s = net.createServer((c) => {
    abertas.add(c); c.on("close", () => abertas.delete(c)).on("error", () => {}); c.setEncoding("utf8"); c.write("220 teste\r\n");
    let resto = "", dados = null, para = [];
    c.on("data", (p) => {
      resto += p;
      for (let i; (i = resto.indexOf(dados === null ? "\r\n" : "\r\n.\r\n")) >= 0;) {
        const parte = resto.slice(0, i); resto = resto.slice(i + (dados === null ? 2 : 5));
        if (dados !== null) { caixa.push({ para, bruto: parte }); dados = null; para = []; c.write("250 ok\r\n"); continue; }
        vistos.push(parte); const nao = recusa(parte); if (nao) { c.write(`${nao}\r\n`); continue; }
        if (/^EHLO/i.test(parte)) c.write("250-teste\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (/^AUTH/i.test(parte)) c.write("235 ok\r\n");
        else if (/^STARTTLS/i.test(parte)) c.write("502 nao tem\r\n");
        else if (/^DATA/i.test(parte)) { dados = ""; c.write("354 mande\r\n"); }
        else { if (/^RCPT/i.test(parte)) para.push(parte.match(/<(.+)>/)[1]); c.write("250 ok\r\n"); }
      }
    });
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const cliente = criarSmtp({ host: "127.0.0.1", porta: s.address().port, usuario: "u", senha: "s", remetente: "Ponto União <oi@ponto.test>", resposta: "ajuda@ponto.test" });
  return { caixa, vistos, porta: s.address().port, cliente, fechar: () => { cliente.fechar(); abertas.forEach((c) => c.destroy()); return new Promise((r) => s.close(r)); } };
}
test("SMTP: a mensagem chega inteira, em HTML e em texto", async () => {
  const s = await servidorSmtp();
  try {
    await s.cliente.conferir(); await s.cliente.enviar({ id: "abc", para: PARA, ...montarEmail("codigo-cadastro", CODIGO) });
    const [{ para, bruto }] = s.caixa; assert.deepEqual(para, [PARA]);
    for (const re of [/^From: .*<oi@ponto\.test>/m, /^Reply-To: ajuda@ponto\.test/m, /^Message-ID: <abc@ponto\.test>/m, /^Auto-Submitted: auto-generated/m, /text\/plain/, /text\/html/, /482913/]) assert.match(bruto, re);
  } finally { await s.fechar(); }
});
test("SMTP: endereço recusado não tem volta; recusa passageira e senha errada têm", async () => {
  const falha = async (re, resposta) => { const s = await servidorSmtp((c) => (re.test(c) ? resposta : null)); try { return await s.cliente.enviar({ para: PARA, assunto: "a", texto: "b" }).then(() => null, (e) => e); } finally { await s.fechar(); } };
  assert.equal(semVolta(await falha(/^RCPT/, "550 nao existe")), true);
  assert.equal(semVolta(await falha(/^RCPT/, "450 depois")), false);
  assert.equal(semVolta(await falha(/^MAIL/, "550 remetente")), false);
  const auth = await falha(/^AUTH/, "535 senha"); assert.equal(auth.code, "EAUTH"); assert.equal(semVolta(auth), false);
});
test("SMTP: fora de casa, sem conexão segura não manda nem a senha", async () => {
  const s = await servidorSmtp(); // não oferece TLS
  const c = criarSmtp({ host: "localhost.", porta: s.porta, usuario: "u", senha: "s", remetente: "a@b.c" });
  try {
    const e = await c.enviar({ para: PARA, assunto: "a", texto: "b" }).then(() => null, (x) => x);
    assert(s.vistos.some((v) => /^EHLO/i.test(v)), "chegou no servidor"); assert.equal(e.code, "ETLS"); assert(!s.vistos.some((v) => /^(AUTH|MAIL|RCPT)/i.test(v))); assert.equal(s.caixa.length, 0);
  } finally { c.fechar(); await s.fechar(); }
});
test("saiu: o conteúdo some do banco; antes disso, fica cifrado", async () => {
  simular.erro = FORA(); await mandarEmail(PARA, "codigo-cadastro", CODIGO, { valeMin: 10 });
  const preso = await unico(); assert.equal(preso.situacao, "esperando");
  assert(!preso.conteudoCifrado.includes(PARA) && !preso.conteudoCifrado.includes("482913")); assert(!preso.erro.includes("@"), "o erro não guarda o endereço");
  assert.equal(await entregarEmails(), 0, "ainda não é hora");
  simular.erro = null; adiantar(16e3); assert.equal(await entregarEmails(), 1); assert.equal(enviados.length, 1);
  const pronto = await unico(); assert.equal(pronto.situacao, "enviado"); assert.equal(pronto.conteudoCifrado, null); assert.equal(await entregarEmails(), 0);
});
test("código vencido não sai; endereço que não existe não insiste; servidor fora desiste no fim", async () => {
  simular.erro = FORA(); await mandarEmail(PARA, "codigo-senha", CODIGO, { valeMin: 10 }); simular.erro = null; adiantar(11 * 6e4); await entregarEmails();
  assert.equal(enviados.length, 0); assert.equal((await unico()).situacao, "vencido");
  await limpar(); simular.erro = NAO_EXISTE(); await mandarEmail(PARA, "senha-mudou"); const x = await unico(); assert.equal(x.situacao, "falhou"); assert.equal(x.tentativas, 1);
  await limpar(); simular.erro = FORA(); await mandarEmail(PARA, "senha-mudou"); for (let i = 0; i < 9; i++) { adiantar(7 * 36e5); await entregarEmails(); }
  const y = await unico(); assert.equal(y.situacao, "falhou"); assert.equal(y.conteudoCifrado, null); assert.equal(y.tentativas, 7);
});
test("duas cópias da API não mandam o mesmo e-mail", async () => {
  simular.erro = FORA(); for (let i = 0; i < 40; i++) await mandarEmail(`p${i}@exemplo.com`, "senha-mudou");
  simular.erro = null; adiantar(16e3); await Promise.all([entregarEmails(), entregarEmails(), entregarEmails()]);
  assert.equal(enviados.length, 40); assert.equal(new Set(enviados.map((e) => e.para)).size, 40);
});
test("acesso: código em HTML, servidor fora não trava o cadastro, e senha nova avisa", async () => {
  simular.erro = FORA(); const { r } = await contaNova({ email: PARA }).catch(() => ({ r: { status: "sem código" } })); assert.notEqual(r.status, 500);
  await limpar(); await contaNova({ email: PARA }); assert.match(enviados[0].html, /482|\d{6}/); assert(enviados.every((e) => e.html && e.texto && e.assunto));
  assert.match(enviados.find((e) => e.assunto === "Novo acesso à sua conta").texto, /Quando: \d+ de [a-zç]+, \d\dh\d\d/);
  adiantar(6e4); const n = navegador(); await n.post("/v1/acesso/codigo", { email: PARA, uso: "senha" });
  const { permissao } = (await n.post("/v1/acesso/codigo/conferir", { email: PARA, uso: "senha", code: codigoPara(PARA) })).corpo;
  const t = await n.post("/v1/acesso/senha", { permissao, senha: `${SENHA}x` }); assert(t.status < 300, JSON.stringify(t.corpo));
  assert.equal(enviados.at(-1).assunto, "Sua senha mudou");
});
