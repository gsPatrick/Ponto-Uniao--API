/** A equipe troca os textos dos e-mails: o que é recusado, a prévia, o teste, e o que sai para quem já estava na fila. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { TEXTOS_EMAIL } from "../../../src/config/conteudo/emails.js";
import { distribuir } from "../../../src/features/avisos/avisos-distribuir.service.js";
import { entregar } from "../../../src/features/avisos/avisos-entregar.service.js";
import { avisar } from "../../../src/features/avisos/avisar.service.js";
import { entregarEmails } from "../../../src/features/emails/emails-fila.service.js";
import { mandarEmail } from "../../../src/features/emails/emails.service.js";
import { enviados, simular } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, navegador, novaEquipe, novoAutonomo, SENHA, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const E = "/v1/equipe/emails", PARA = "ana@exemplo.com", CODIGO = { codigo: "482913", minutos: 10 };
const ok = (r) => { assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const trocar = (n, modelo, novos) => trocarConteudo(n, "emails", (v) => ({ ...v, [modelo]: { ...v[modelo], ...novos } }));
const nega = (r, campo) => assert.deepEqual([r.status, r.corpo.error, r.corpo.campo], [400, "dado-invalido", campo], JSON.stringify(r.corpo).slice(0, 300));
const comSenha = async () => { const e = await novaEquipe(); await e.conta.update({ senhaHash: await guardarSenha(SENHA) }); return e; };

test("recusa o que quebraria o e-mail ou acusaria a pessoa, e diz o campo", async () => {
  const { n } = await novaEquipe();
  for (const [modelo, campo, v] of [
    ["codigo-senha", "assunto", ""], ["codigo-senha", "assunto", "Código {codigo}"], ["codigo-senha", "validade", "Vale por pouco tempo."], ["codigo-senha", "nota", ""], ["convite-gestor", "abertura", "Venha trabalhar aqui."], ["conta-inativada", "comData", "Guardamos até lá."],
    ["cadastro-recusado", "abertura", "Houve suspeita de FRAUDE."], ["cadastro-recusado", "fim", "O documento parece falsificado."], ["senha-mudou", "botao", ""], ["senha-mudou", "abertura", "<b>Oi</b>"], ["senha-mudou", "abertura", "Oi, {nome}"], ["pix-enviado", "fim", "A loja pagou 10% de taxa."], ["moldura", "seguranca", ""], ["codigo-entrar", "assunto", "a".repeat(91)],
  ]) nega(await trocar(n, modelo, { [campo]: v }), `${modelo}.${campo}`);
  assert.equal((await trocar(n, "codigo-senha", { outro: "x" })).status, 400); assert.equal((await trocarConteudo(n, "emails", ({ aviso: _, ...v }) => v)).status, 400, "modelo não some");
  assert.equal(await M.ConteudoVersao.count({ where: { chave: "emails", inicial: false } }), 0);
});
test("e-mail que já estava na fila sai com o texto e a assinatura de quando nasceu; o novo, com os novos; o contato é o de agora", async () => {
  const e = await comSenha(); simular.erro = Object.assign(new Error("fora"), { code: "ECONNECTION" });
  await mandarEmail(PARA, "senha-mudou"); const [velho] = await M.Email.findAll(), nasceu = velho.conteudoVersao;
  ok(await trocar(e.n, "senha-mudou", { assunto: "Senha nova" })); ok(await trocarConteudo(e.n, "remetente", (v) => ({ ...v, nome: "Outro nome" }), { senha: SENHA })); ok(await trocarConteudo(e.n, "contatos", (v) => ({ ...v, email: "ajuda@pontouniao.com.br" }), { senha: SENHA }));
  await mandarEmail(PARA, "senha-mudou"); simular.erro = null; enviados.length = 0; adiantar(16e3); assert.equal(await entregarEmails(), 2);
  const por = Object.fromEntries(enviados.map((x) => [x.assunto, x])); assert.deepEqual(Object.keys(por).toSorted(), ["Senha nova", "Sua senha mudou"]);
  assert.deepEqual([por["Sua senha mudou"].remetente.nome, por["Senha nova"].remetente.nome], ["Ponto União", "Outro nome"]); for (const x of enviados) assert.match(x.html, /ajuda@pontouniao\.com\.br/);
  await velho.reload(); assert.deepEqual([velho.situacao, velho.conteudoVersao], ["enviado", nasceu], "o registro diz com que texto saiu");
});
test("aviso por e-mail que esperava a vez também sai com o texto de quando entrou na fila", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(); await a.conta.update({ preferencias: { ...a.conta.preferencias, canalEmail: true, canalCelular: false } });
  const nota = async (chave) => { await avisar({ conta: a.conta.id, tipo: "suspensao", titulo: `Aviso ${chave}`, texto: "Confira.", chave }); while (await distribuir()); };
  await nota("um"); ok(await trocar(n, "aviso", { motivo: "Motivo trocado." })); await nota("dois"); enviados.length = 0; adiantar(36e5); await entregar();
  const texto = (t) => enviados.find((x) => x.assunto === t)?.texto ?? ""; assert.match(texto("Aviso um"), /os avisos por e-mail estão ligados/); assert.match(texto("Aviso dois"), /Motivo trocado\./);
});
test("texto guardado que não serve mais não segura o código: sai com o inicial", async () => {
  await M.ConteudoVersao.create({ versao: (await M.ConteudoVersao.max("versao")) + 1, chave: "emails", inicial: false, mudancas: [], motivo: "teste", em: new Date(), valor: { "codigo-senha": { assunto: "Use {nada}", abertura: "Oi" }, "senha-mudou": "x" } });
  await mandarEmail(PARA, "codigo-senha", CODIGO); assert.equal(enviados.at(-1).assunto, TEXTOS_EMAIL["codigo-senha"].assunto); assert.match(enviados.at(-1).texto, /482913/); await mandarEmail(PARA, "senha-mudou"); assert.equal(enviados.at(-1).assunto, "Sua senha mudou");
});
test("prévia mostra cada situação do e-mail com o rascunho, sem gravar nem mandar; as conferências são as de salvar", async () => {
  const { n } = await novaEquipe(), antes = await M.ConteudoVersao.count(), { itens } = ok(await n.get(E)); assert.deepEqual(itens.map((i) => i.modelo).toSorted(), Object.keys(TEXTOS_EMAIL).toSorted()); assert.ok(itens.every((i) => i.nome && i.grupo && i.exemplos.length));
  const textos = { ...TEXTOS_EMAIL["cadastro-aprovado"], assunto: "Deu certo", autonomoBotao: "Quero ver" }, p = ok(await n.post(`${E}/cadastro-aprovado/previa`, { textos })); assert.deepEqual(p.itens.map((i) => [i.nome, i.assunto]), [["autônomo", "Deu certo"], ["com camiseta", "Deu certo"], ["sem nome", "Deu certo"], ["empresa", "Deu certo"]]);
  assert.match(p.itens[0].html, /Quero ver/); assert.doesNotMatch(p.itens[3].html, /Quero ver/); assert.match(ok(await n.post(`${E}/moldura/previa`, { textos: { ...TEXTOS_EMAIL.moldura, termos: "As regras" } })).itens[0].html, />As regras</);
  nega(await n.post(`${E}/cadastro-aprovado/previa`, { textos: { ...textos, titulo: "{valor}" } }), "cadastro-aprovado.titulo"); assert.equal((await n.post(`${E}/nada/previa`, {})).status, 400); assert.equal((await n.post(`${E}/_base/previa`, {})).status, 400);
  assert.equal(await M.ConteudoVersao.count(), antes); assert.equal(enviados.length, 0);
});
test("teste vai só para quem pediu, marcado e anotado; tem limite; servidor fora é dito na hora", async () => {
  const e = await novaEquipe(), url = `${E}/pix-enviado/teste`, textos = { ...TEXTOS_EMAIL["pix-enviado"], titulo: "Chegou o seu Pix" };
  const r = ok(await e.n.post(url, { textos })); assert.deepEqual([r.enviado, r.para, r.assunto], [true, e.conta.email, "[Teste] Seu Pix foi enviado"]); assert.equal(enviados.length, 1); assert.equal(enviados[0].para, e.conta.email); assert.match(enviados[0].texto, /Chegou o seu Pix/);
  assert.equal((await e.n.post(url, { para: PARA })).status, 400, "ninguém escolhe o destino"); assert.equal(await M.Auditoria.count({ where: { acao: "conteudo.testar-email", alvo: "pix-enviado" } }), 1);
  simular.erro = Object.assign(new Error("fora"), { code: "EAUTH" }); const x = await e.n.post(url, {}); assert.deepEqual([x.status, x.corpo.error], [502, "email-nao-saiu"]); simular.erro = null;
  for (let i = 0; i < 18; i++) ok(await e.n.post(url, {})); assert.equal((await e.n.post(url, {})).status, 429);
});
test("os textos dos e-mails não saem na configuração pública", async () => { assert.doesNotMatch(JSON.stringify((await navegador().get("/v1/config")).corpo), /codigo-senha|Crie uma senha nova/); });
