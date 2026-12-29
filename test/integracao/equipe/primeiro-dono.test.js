/** Banco vazio em produção: o dono nasce do env, uma vez só, e cai nas perguntas do primeiro acesso. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { criarPrimeiroDono } from "../../../src/features/equipe-donos/primeiro-dono.service.js";
import { conferirSenha } from "../../../src/utils/cripto.js";
import { descer, limpar, modelos as M, novaEquipe, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const dados = { email: "dono@pontouniao.com.br", senha: "Uma-senha-boa-9" };

test("cria um dono vazio, e subir de novo não cria outro nem troca a senha", async () => {
  assert.equal(await criarPrimeiroDono(dados), "criado");
  const c = await M.Conta.findOne({ where: { tipo: "equipe" } });
  assert.deepEqual([c.email, c.donoEquipe, c.preferencias], [dados.email, true, { guia: "dados" }]);
  assert.equal(await criarPrimeiroDono({ email: "outro@pontouniao.com.br", senha: "Outra-senha-9" }), "ja-tem");
  await c.reload(); assert.equal(await conferirSenha(c.senhaHash, dados.senha), true); assert.equal(await M.Conta.count(), 1);
});
test("com alguém na equipe não cria, e sem os dados também não", async () => {
  assert.equal(await criarPrimeiroDono({ email: "", senha: "" }), "sem-dados"); assert.equal(await M.Conta.count(), 0);
  await novaEquipe(); assert.equal(await criarPrimeiroDono(dados), "ja-tem");
});
test("duas subidas juntas criam um só", async () => {
  assert.deepEqual((await Promise.all([criarPrimeiroDono(dados), criarPrimeiroDono(dados)])).sort(), ["criado", "ja-tem"]);
});
