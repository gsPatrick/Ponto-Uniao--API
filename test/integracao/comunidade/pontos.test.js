/** Os pontos da Comunidade: um por pessoa em cada item, nunca no próprio, somados no perfil, no Início e em uma linha do sino. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novoAutonomo, subir, trocarConteudo, trocarRegras, novaEquipe } from "../../apoio/index.js";

const C = "/v1/comunidade", NADA = { foto: false, lugar: false, funcoes: false, conquistas: false };
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo).slice(0, 300));
before(subir); after(descer);
beforeEach(async () => { await limpar(); await trocarRegras({ COMUNIDADE_LIGADA: true }); await trocarConteudo((await novaEquipe()).n, "comunidade", (v) => { v.publicacaoPassaAntes = false; return v; }); });
const membro = async (nome = "Lia", mostra = NADA) => { const p = await novoAutonomo(); const eu = ok(await p.n.put(`${C}/eu`, { nome, mostra })); return { ...p, perfil: eu.perfil.id }; };
const publicar = async (p, texto = "Bom dia, gente.") => ok(await p.n.post(`${C}/publicacoes`, { assunto: "conversa", texto }), 201);
const comentar = async (p, id, texto = "Boa!") => ok(await p.n.post(`${C}/publicacoes/${id}/comentarios`, { texto }), 201);
const dar = (p, id) => p.n.put(`${C}/itens/${id}/ponto`), tirar = (p, id) => p.n.delete(`${C}/itens/${id}/ponto`);
const soma = async (p) => ok(await p.n.get(`${C}/eu`)).pontos;
const resumo = async (p) => ok(await p.n.get(`${C}/resumo`));
const doSino = async (p) => ok(await p.n.get("/v1/avisos")).itens.filter((x) => x.kind === "pontos");

test("um ponto por pessoa em cada item: repetir e tocar ao mesmo tempo não soma, tirar desfaz, e no próprio não dá", async () => {
  const a = await membro(), b = await membro("Caio"), c = await membro("Duda"), p = await publicar(a), k = await comentar(b, p.id);
  assert.deepEqual([p.pontos, p.meuPonto, k.pontos], [0, false, 0]);
  const juntos = await Promise.all([dar(b, p.id), dar(b, p.id), dar(b, p.id), dar(c, p.id), dar(c, p.id)]); for (const r of juntos) ok(r);
  assert.deepEqual(ok(await dar(b, p.id)), { id: p.id, pontos: 2, meuPonto: true }); assert.equal(ok(await dar(a, k.id)).pontos, 1);
  nega(await dar(a, p.id), 422, "comunidade-seu"); nega(await dar(b, k.id), 422, "comunidade-seu");
  assert.deepEqual([await soma(a), await soma(b)], [2, 1]);
  await Promise.all([tirar(b, p.id), tirar(b, p.id)]); assert.deepEqual(ok(await tirar(b, p.id)), { id: p.id, pontos: 1, meuPonto: false }); assert.equal(await soma(a), 1);
  const visto = ok(await c.n.get(`${C}/publicacoes/${p.id}`)); assert.deepEqual([visto.pontos, visto.meuPonto, visto.autor.pontos], [1, true, 1]);
});
test("sem entrar não dá ponto; com a Comunidade desligada, só dá para tirar", async () => {
  const a = await membro(), b = await membro("Caio"), fora = await novoAutonomo(), p = await publicar(a);
  nega(await dar(fora, p.id), 422, "comunidade-entrar"); ok(await dar(b, p.id)); await trocarRegras({ COMUNIDADE_LIGADA: false });
  nega(await dar(b, p.id), 422, "modulo-desligado"); assert.equal(ok(await tirar(b, p.id)).pontos, 0); assert.equal((await resumo(b)).ligada, false);
});
test("a soma aparece junto do nome, nos comentários e no perfil, e quem prefere esconde", async () => {
  const a = await membro(), b = await membro("Caio"), p = await publicar(a), k = await comentar(a, p.id); ok(await dar(b, p.id)); ok(await dar(b, k.id));
  const vistos = async () => [ok(await b.n.get(`${C}/publicacoes`)).itens[0].autor.pontos, ok(await b.n.get(`${C}/publicacoes/${p.id}/comentarios`)).itens[0].autor.pontos, ok(await b.n.get(`${C}/perfis/${a.perfil}`)).pontos];
  assert.deepEqual(await vistos(), [2, 2, 2]); ok(await a.n.put(`${C}/eu`, { nome: "Lia", mostra: { ...NADA, pontos: false } }));
  assert.deepEqual(await vistos(), [null, null, null]); assert.equal(await soma(a), 2, "a própria pessoa continua vendo");
});
test("escondido, retirado, de quem saiu ou em conversa que sumiu deixa de contar, e volta se for liberado; apagado não volta", async () => {
  const e = await novaEquipe(), a = await membro(), b = await membro("Caio"), p = await publicar(a), k = await comentar(b, p.id); ok(await dar(b, p.id)); ok(await dar(a, k.id));
  const decidir = async (decisao) => ok(await e.n.post(`/v1/equipe/comunidade/itens/${p.id}/decisao`, { decisao, motivo: "Conferimos." }));
  await decidir("retirar"); assert.deepEqual([await soma(a), await soma(b)], [0, 0]); await decidir("publicar"); assert.deepEqual([await soma(a), await soma(b)], [1, 1]);
  ok(await a.n.delete(`${C}/eu`)); assert.deepEqual([await soma(a), await soma(b)], [0, 0]); ok(await a.n.put(`${C}/eu`, { nome: "Lia", mostra: NADA })); assert.deepEqual([await soma(a), await soma(b)], [1, 1]);
  assert.equal((await a.n.delete(`${C}/itens/${p.id}`)).status, 204); assert.deepEqual([await soma(a), await soma(b)], [0, 0]);
});
test("o ponto não muda a Pontuação nem as missões que a pessoa vê", async () => {
  const a = await membro(), b = await membro("Caio"), p = await publicar(a), ver = async () => JSON.stringify([ok(await a.n.get("/v1/autonomo/reputacao")), ok(await a.n.get("/v1/autonomo/missoes"))]);
  const antes = await ver(); ok(await dar(b, p.id)); assert.equal(await ver(), antes);
});
test("resumo do Início: pontos, novidades desde a visita, respostas dos outros e duas publicações recentes, sem bloqueados", async () => {
  const a = await membro(), b = await membro("Caio"), c = await membro("Duda"), fora = await novoAutonomo(), p = await publicar(a); await publicar(b, "Um"); await publicar(b, "Dois"); await publicar(c, "Três");
  ok(await dar(b, p.id)); ok(await dar(c, p.id)); await comentar(b, p.id); await comentar(a, p.id, "Obrigada");
  let r = await resumo(a); assert.deepEqual([r.ligada, r.pode, r.dentro, r.pontos, r.pontosNovos, r.respostasNovas], [true, "publicar", true, 2, 2, 1]);
  assert.deepEqual(r.recentes.map((x) => x.texto), ["Três", "Dois"]); assert.deepEqual(Object.keys(r.recentes[0]).toSorted(), ["autor", "comentarios", "em", "id", "pontos", "texto"]); assert.deepEqual(Object.keys(r.recentes[0].autor).toSorted(), ["foto", "nome"]);
  assert.equal((await a.n.post(`${C}/visita`)).status, 204); r = await resumo(a); assert.deepEqual([r.pontos, r.pontosNovos, r.respostasNovas], [2, 0, 0]);
  ok(await a.n.put(`${C}/perfis/${c.perfil}/bloqueio`)); assert.deepEqual((await resumo(a)).recentes.map((x) => x.texto), ["Dois", "Um"]);
  r = await resumo(fora); assert.deepEqual([r.dentro, r.pontos, r.pontosNovos, r.respostasNovas, r.recentes.length], [false, 0, 0, 0, 2]);
});
test("no sino, os pontos vêm em uma linha só; não saem por e-mail nem no celular, e a pessoa desliga", async () => {
  const a = await membro(), b = await membro("Caio"), c = await membro("Duda"), p = await publicar(a); assert.deepEqual(await doSino(a), []); ok(await dar(b, p.id));
  const [um] = await doSino(a); assert.equal(um.title, "Sua publicação recebeu 1 ponto"); ok(await dar(c, p.id));
  const [dois, ...mais] = await doSino(a); assert.deepEqual([dois.title, mais.length], ["Sua publicação recebeu 2 pontos", 0]); assert.notEqual(dois.id, um.id, "ponto novo acende de novo");
  const k = await comentar(a, p.id); ok(await dar(b, k.id)); assert.equal((await doSino(a))[0].title, "O que você escreveu recebeu 3 pontos");
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id } }), 0); assert.equal(await M.Entrega.count({ where: { contaId: a.conta.id } }), 0);
  ok(await a.n.patch("/v1/conta/preferencias", { comunidade: false })); assert.deepEqual(await doSino(a), []); ok(await a.n.patch("/v1/conta/preferencias", { comunidade: true })); assert.equal((await doSino(a)).length, 1);
  await a.n.post(`${C}/visita`); assert.deepEqual(await doSino(a), []);
});
