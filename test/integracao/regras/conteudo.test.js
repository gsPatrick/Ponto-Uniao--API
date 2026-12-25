import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { CHAVES, POR_CHAVE } from "../../../src/features/equipe-apoio/equipe-apoio.constants.js";
import { EDITAVEL } from "../../../src/config/conteudo/index.js";
import { FUNCOES } from "../../../src/config/funcoes.js";
import { doDia, hoje as vidaHoje, salvar as salvarVida } from "../../../src/features/vida/vida.service.js";
import * as vidaSchema from "../../../src/features/vida/vida.schema.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novoAutonomo, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); await trocarRegras({ COMUNIDADE_LIGADA: true }); }); // começa desligada, e aqui se mandam dicas

test("config: tudo da seção 10, público, com versão e 304", async () => {
  const r = await navegador().get("/v1/config");
  assert.equal(r.status, 200);
  const c = r.corpo;
  assert.equal(c.funcoes.length, 15); assert.equal(c.cursos.length, 17); assert.equal(c.conquistas.itens.length, 16);
  assert.equal(c.comunidade.dicas.length, 12); assert.equal(c.vida.frases.length, 14); assert.equal(c.vida.versiculos.length, 14);
  assert.deepEqual(c.funcoes[0], { id: "caixa", name: "Operador de caixa", rate: 20 });
  assert.ok(FUNCOES.every((f) => c.cursos.some((x) => x.id === f.id)), "um curso por função");
  assert.equal(c.cursos.find((x) => x.id === "acougue").minutes, 5); assert.equal(c.cursos.find((x) => x.id === "caixa").minutes, 3);
  assert.deepEqual(c.regras.PAUSE_DAYS, [1, 3, 7]); assert.equal(c.regras.DUE_DAY, 28);
  assert.deepEqual([c.contatos.whatsapp, "whatsapp" in c.suporte, "remetente" in c], ["", false, false], "não há número de verdade, nem exemplo, e o remetente é só da equipe"); assert.equal(c.seguro.valendo, false);
  assert.ok(c.seguro.dados.every(([, v]) => v === "Exemplo, a definir"));
  assert.ok(c.legal.textos.termos.title && c.legal.textos["conta-propria"].title); assert.equal(c.legal.versao, VERSAO_LEGAL);
  assert.ok(c.feriados.dias.some((d) => d.name === "Natal")); assert.ok(c.duvidas.trabalhar.length && c.motivos.falta.length === 6);
  assert.match(r.cabecalhos.get("cache-control"), /public/); assert.equal(r.cabecalhos.get("etag"), `"${c.versao}"`);
  assert.equal((await navegador().get("/v1/config", { "if-none-match": r.cabecalhos.get("etag") })).status, 304);
});
test("conteúdo do código passa no formato que a equipe precisa seguir", () => {
  assert.deepEqual(CHAVES.toSorted(), Object.keys(EDITAVEL).toSorted());
  // Os termos do código ainda têm [[partes por preencher]], e publicar pede versão maior.
  const legal = JSON.parse(JSON.stringify({ ...EDITAVEL.legal, versao: "1.0" }).replace(/\[\[([^"[\]]+)\]\]/g, "$1"));
  for (const k of CHAVES) assert.deepEqual(POR_CHAVE[k].safeParse(k === "legal" ? legal : EDITAVEL[k]).error?.issues, undefined, k);
});
test("equipe troca conteúdo: muda a versão, vale nas rotas e volta ao padrão", async () => {
  const { n } = await novaEquipe(); const pessoa = await novoAutonomo();
  const antes = await n.get("/v1/config");
  const frases = [{ id: "nova", text: "Texto da equipe." }];
  const r = await trocarConteudo(n, "frases", frases);
  assert.equal(r.status, 200); assert.equal(r.corpo.trocado, true);
  const depois = await n.get("/v1/config", { "if-none-match": antes.cabecalhos.get("etag") });
  assert.equal(depois.status, 200); assert.deepEqual(depois.corpo.vida.frases, frases); assert.notEqual(depois.corpo.versao, antes.corpo.versao);
  assert.equal((await vidaHoje(pessoa)).texto.id, "nova");
  assert.equal(await M.Auditoria.count({ where: { acao: "conteudo.trocar", alvo: "frases" } }), 1);
  assert.equal((await n.delete("/v1/equipe/conteudos/frases", { base: r.corpo.versao, motivo: "voltar" })).corpo.trocado, false);
  assert.equal((await n.get("/v1/config")).corpo.versao, antes.corpo.versao);
  assert.equal((await n.get("/v1/equipe/conteudos")).corpo.itens.length, CHAVES.length);
});
test("equipe: chave fora da lista, formato errado, id repetido e curso retirado são recusados", async () => {
  const { n } = await novaEquipe();
  for (const [chave, valor] of [["termos", {}], ["__proto__", {}], ["constructor", {}], ["frases", []], ["frases", "x"], ["frases", [{ id: "a", text: "1" }, { id: "a", text: "2" }]], ["whatsapp", { number: "", sample: "x" }], ["contatos", { ...EDITAVEL.contatos, whatsapp: "abc" }], ["cursos", EDITAVEL.cursos.slice(1)]]) {
    assert.equal((await n.put(`/v1/equipe/conteudos/${chave}`, { base: 1, motivo: "teste", valor })).status, 400, chave);
  }
  assert.equal(await M.ConteudoVersao.count({ where: { inicial: false } }), 0);
  const { n: dono } = await novaEmpresa(); const { n: pessoa } = await novoAutonomo();
  for (const x of [dono, pessoa, navegador()]) assert.equal((await x.put("/v1/equipe/conteudos/frases", { valor: [{ id: "a", text: "1" }] })).status, 401);
});
test("vida desligada: nenhuma rota responde, e o que a pessoa guardou continua", async () => {
  const { n, conta } = await novoAutonomo(); await conta.update({ preferencias: { vida: { tipo: "versiculo", salvas: ["f1"] } } });
  assert.equal((await n.get("/v1/vida/hoje")).status, 404); assert.equal((await n.patch("/v1/autonomo/vida", { tipo: "nada" })).status, 404);
  await conta.reload(); assert.deepEqual(conta.preferencias.vida, { tipo: "versiculo", salvas: ["f1"] });
});
test("vida, se voltar: texto do dia igual ao do front, muda à meia-noite de Brasília, e guardar não apaga a escolha", async () => {
  const quem = await novoAutonomo(); const { conta } = quem;
  const { frases, versiculos } = EDITAVEL;
  // Mesma conta do front: Math.round(meia-noite local / dia) % tamanho. Brasília é UTC-3.
  for (const dia of ["2026-12-24", "2026-01-01", "2028-02-29"]) assert.equal(doDia(frases, dia).id, frases[Math.round(Date.parse(`${dia}T03:00:00Z`) / 864e5) % 14].id);
  const hoje = await vidaHoje(quem);
  assert.equal(hoje.tipo, "frase"); assert.deepEqual(hoje.texto, doDia(frases, hoje.dia));
  adiantar(864e5); assert.notEqual((await vidaHoje(quem)).texto.id, hoje.texto.id); adiantar(-864e5);
  await Promise.all([salvarVida(quem, { tipo: "versiculo" }), salvarVida(quem, { salvas: ["f1", "v2", "f1", "nao-existe"] })]);
  await conta.reload(); const agora = await vidaHoje(quem);
  assert.equal(agora.tipo, "versiculo"); assert.deepEqual(agora.salvas, ["f1", "v2"]); assert.deepEqual(agora.texto, doDia(versiculos, agora.dia)); assert.equal(agora.guardadas.length, 2);
  assert.deepEqual(conta.preferencias.vida, { tipo: "versiculo", salvas: ["f1", "v2"] });
  await salvarVida(quem, { tipo: "nada" }); assert.equal((await vidaHoje(quem)).texto, null);
  for (const x of [{ tipo: "salmo" }, { cor: 1 }]) assert.equal(vidaSchema.salvar.body.safeParse(x).success, false);
});
test("comunidade: lista por assunto, uma reação por pessoa, contagem somada", async () => {
  const [a, b] = [await novoAutonomo(), await novoAutonomo()];
  const lista = (await a.n.get("/v1/comunidade/dicas?assunto=dinheiro")).corpo;
  assert.ok(lista.itens.length && lista.itens.every((d) => d.about === "dinheiro")); assert.deepEqual(lista.itens[0].reacoes, { ajudou: 0, usar: 0, faco: 0 });
  await a.n.put("/v1/comunidade/dicas/d1/reacao", { reacao: "ajudou" }); await b.n.put("/v1/comunidade/dicas/d1/reacao", { reacao: "ajudou" });
  await Promise.all(["usar", "faco", "usar"].map((reacao) => a.n.put("/v1/comunidade/dicas/d1/reacao", { reacao })));
  const r = (await a.n.put("/v1/comunidade/dicas/d1/reacao", { reacao: "usar" })).corpo;
  assert.deepEqual(r, { id: "d1", reacoes: { ajudou: 1, usar: 1, faco: 0 }, minha: "usar" });
  assert.equal((await a.n.put("/v1/comunidade/dicas/d1/reacao", { reacao: null })).corpo.minha, ""); assert.equal(await M.Reacao.count(), 1);
  assert.equal((await a.n.put("/v1/comunidade/dicas/d99/reacao", { reacao: "usar" })).status, 404); assert.equal((await a.n.put("/v1/comunidade/dicas/d1/reacao", { reacao: "amei" })).status, 400);
  assert.equal((await a.n.get("/v1/comunidade/dicas?assunto=outro")).status, 400);
});
test("comunidade: sugestão só aparece depois da equipe, sem nome; retirar tira do mural", async () => {
  const [a, b, equipe] = [await novoAutonomo(), await novoAutonomo(), await novaEquipe()];
  assert.equal((await a.n.post("/v1/comunidade/dicas", { texto: "curta" })).status, 400); assert.equal((await a.n.post("/v1/comunidade/dicas", { texto: "x".repeat(281) })).status, 400);
  const chave = { "idempotency-key": "dica-1" };
  const [d1, d2] = [await a.n.post("/v1/comunidade/dicas", { texto: "Leve um lanche leve." }, chave), await a.n.post("/v1/comunidade/dicas", { texto: "Leve um lanche leve." }, chave)];
  assert.equal(d1.status, 201); assert.equal(d1.corpo.id, d2.corpo.id); assert.equal(await M.Dica.count(), 1);
  const { id } = d1.corpo;
  assert.equal((await b.n.get("/v1/comunidade/dicas")).corpo.total, 12); assert.equal((await b.n.put(`/v1/comunidade/dicas/${id}/reacao`, { reacao: "usar" })).status, 404);
  assert.equal((await equipe.n.get("/v1/equipe/dicas")).corpo.itens[0].de.nome, a.autonomo.nome);
  assert.equal((await equipe.n.post(`/v1/equipe/dicas/${id}/decisao`, { decisao: "publicar" })).status, 400);
  assert.equal((await equipe.n.post(`/v1/equipe/dicas/${id}/decisao`, { decisao: "publicar", assunto: "cuidado" })).corpo.situacao, "publicada");
  assert.equal((await equipe.n.post(`/v1/equipe/dicas/${id}/decisao`, { decisao: "publicar", assunto: "cuidado" })).status, 422);
  const mural = (await b.n.get("/v1/comunidade/dicas?assunto=cuidado")).corpo; const nova = mural.itens.at(-1);
  assert.equal(nova.id, id); assert.ok(!JSON.stringify(mural).includes(a.autonomo.nome)); assert.equal((await b.n.put(`/v1/comunidade/dicas/${id}/reacao`, { reacao: "usar" })).status, 200);
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id } }), 1);
  assert.equal((await b.n.delete(`/v1/comunidade/dicas/${id}`)).status, 404); assert.equal((await a.n.delete(`/v1/comunidade/dicas/${id}`)).status, 204);
  assert.equal((await b.n.get("/v1/comunidade/dicas")).corpo.total, 12); assert.equal(await M.Reacao.count(), 0);
});
test("comunidade: dica recusada diz o motivo, e publicar depois tira o motivo", async () => {
  const [a, equipe] = [await novoAutonomo(), await novaEquipe()]; const motivo = "Ela cita o nome de uma loja.";
  const { id } = (await a.n.post("/v1/comunidade/dicas", { texto: "Leve um lanche leve." })).corpo; const url = `/v1/equipe/dicas/${id}/decisao`;
  assert.equal((await equipe.n.post(url, { decisao: "recusar", motivo: "não" })).status, 400);
  assert.equal((await equipe.n.post(url, { decisao: "recusar", motivo })).corpo.motivo, motivo);
  assert.deepEqual((await a.n.get("/v1/comunidade/mural")).corpo.dicas.map((d) => [d.situacao, d.motivo]), [["recusada", motivo]]);
  await equipe.n.post(url, { decisao: "publicar", assunto: "cuidado" }); assert.equal("motivo" in (await a.n.get("/v1/comunidade/mural")).corpo.dicas[0], false);
});
test("comunidade: centenas de dicas em páginas, sem repetir nem pular", async () => {
  const { n, conta } = await novoAutonomo();
  await M.Dica.bulkCreate(Array.from({ length: 300 }, (_, i) => ({ contaId: conta.id, assunto: "trabalho", texto: `Dica número ${i}`, situacao: "publicada" })));
  const ids = []; let cursor = "0", antes = performance.now();
  while (cursor !== null) { const r = (await n.get(`/v1/comunidade/dicas?limite=50&cursor=${cursor}`)).corpo; assert.equal(r.total, 312); ids.push(...r.itens.map((d) => d.id)); cursor = r.proximo; }
  assert.equal(ids.length, 312); assert.equal(new Set(ids).size, 312); assert.ok(performance.now() - antes < 3000);
});
