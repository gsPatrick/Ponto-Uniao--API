/** A Comunidade começa desligada: quem liga é a equipe, no painel. Fica fora de pessoas.test.js, que liga antes de cada teste. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, navegador, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

const C = "/v1/comunidade", NADA = { foto: false, lugar: false, funcoes: false, conquistas: false };
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo).slice(0, 300));
before(subir); after(descer); beforeEach(limpar);
test("começa desligada: ninguém entra, publica, reage nem sugere dica até a equipe ligar; as dicas da equipe continuam", async () => {
  const a = await novoAutonomo(), perfil = { nome: "Lia", mostra: NADA }, dica = () => a.n.post(`${C}/dicas`, { texto: "Chegue dez minutos antes." });
  assert.equal((await navegador().get("/v1/config")).corpo.regras.COMMUNITY, false);
  for (const r of [await a.n.put(`${C}/eu`, perfil), await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "Oi" }), await a.n.post(`${C}/fotos`), await dica(), await a.n.put(`${C}/dicas/d1/reacao`, { reacao: "usar" })]) nega(r, 422, "modulo-desligado");
  assert.equal(ok(await a.n.get(`${C}/eu`)).entrou, false); assert.ok(ok(await a.n.get(`${C}/dicas`)).total > 0);
  await trocarRegras({ COMUNIDADE_LIGADA: true }); ok(await a.n.put(`${C}/eu`, perfil)); ok(await dica(), 201);
});
