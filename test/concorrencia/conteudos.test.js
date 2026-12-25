/** Duas pessoas da equipe salvando ao mesmo tempo, e duas cópias da API. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { conteudoAgora } from "../../src/features/conteudo/conteudos-ler.service.js";
import { descer, limpar, modelos as M, navegador, novaEquipe, subir } from "../apoio/index.js";

const C = "/v1/equipe/conteudos";
before(subir); after(descer); beforeEach(limpar);
test("dez salvando a mesma chave da mesma base: uma entra, e as outras recebem 409", async () => {
  const equipes = await Promise.all(Array.from({ length: 10 }, novaEquipe)), { versao: base } = (await equipes[0].n.get(`${C}/frases`)).corpo;
  const rs = await Promise.all(equipes.map(({ n }, i) => n.put(`${C}/frases`, { base, motivo: "teste", valor: [{ id: "a", text: `Texto ${i}` }] })));
  assert.deepEqual(rs.map((r) => r.status).toSorted(), [200, ...Array(9).fill(409)]); assert.ok(rs.every((r) => r.status === 200 || r.corpo.error === "conteudo-mudou")); assert.equal(await M.ConteudoVersao.count({ where: { inicial: false } }), 1);
});
test("chaves diferentes ao mesmo tempo: todas entram, cada uma com o seu número", async () => {
  const equipes = await Promise.all(Array.from({ length: 4 }, novaEquipe)), lista = (await equipes[0].n.get(C)).corpo.itens, de = (chave) => lista.find((i) => i.chave === chave);
  const mudar = { frases: [{ id: "a", text: "x" }], versiculos: [{ id: "a", ref: "Salmos 1:1", text: "x" }], dicas: de("dicas").valor.slice(1), novidades: { ...de("novidades").valor, versao: "9.9.9" } };
  const rs = await Promise.all(Object.entries(mudar).map(([chave, valor], i) => equipes[i].n.put(`${C}/${chave}`, { base: de(chave).versao, motivo: "teste", valor }))); assert.deepEqual(rs.map((r) => r.status), [200, 200, 200, 200]); assert.equal(new Set(rs.map((r) => r.corpo.versao)).size, 4);
});
test("na mesma transação a leitura não muda no meio; fora dela, a troca de outra cópia da API aparece na hora em quem grava", async () => {
  const { n, conta } = await novaEquipe(), publicar = async (text) => { const v = (await M.ConteudoVersao.max("versao")) + 1; await M.ConteudoVersao.create({ versao: v, chave: "frases", valor: [{ id: "a", text }], mudancas: [], por: conta.id, porNome: "outra cópia", motivo: "x", ip: "", em: new Date() }); };
  await publicar("um"); await M.sequelize.transaction(async (t) => { const a = await conteudoAgora("frases", t); await publicar("dois"); assert.deepEqual(await conteudoAgora("frases", t), a); });
  assert.equal((await conteudoAgora("frases")).valor[0].text, "dois"); assert.equal((await n.get(`${C}/frases`)).corpo.valor[0].text, "dois");
  // Qualquer gravação relê: a cópia que não publicou fica em dia sem esperar os cinco segundos.
  await navegador().post("/v1/acesso/entrar", { email: "a@b.com", senha: "12345678" }); assert.equal((await navegador().get("/v1/config")).corpo.vida.frases[0].text, "dois");
});
