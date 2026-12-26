/** Texto de página do site não muda pelo painel. As chaves `site` (106) e `sitemeta` (101) continuam no banco, e ninguém as lê. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { sequelize } from "../../../src/models/index.js";
import { descer, limpar, navegador, novaEquipe, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
for (const chave of ["site", "sitemeta"]) test(`a chave ${chave} não sai em /config, não aparece no painel e não aceita troca`, async () => {
  const [[{ total }]] = await sequelize.query("SELECT count(*)::int AS total FROM conteudos_versoes WHERE chave = :chave", { replacements: { chave } }); assert.ok(total > 0);
  assert.equal(chave in (await navegador().get("/v1/config")).corpo, false); const { n } = await novaEquipe();
  assert.equal((await n.get("/v1/equipe/conteudos")).corpo.itens.some((i) => i.chave === chave), false);
  assert.ok((await n.get("/v1/equipe/conteudos/campos")).corpo.campos.every((c) => c.chave !== chave));
  for (const r of [await n.get(`/v1/equipe/conteudos/${chave}`), await n.put(`/v1/equipe/conteudos/${chave}`, { base: 1, motivo: "teste", valor: {} })]) assert.ok([400, 404].includes(r.status), String(r.status));
});
test("o que o site ainda recebe do painel: contatos, dados da empresa, funções e dúvidas", async () => {
  const { n } = await novaEquipe(); const r = await trocarConteudo(n, "duvidas", (v) => { v.trabalhar[0].q = "Pergunta nova?"; return v; }); assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 200));
  const c = (await navegador().get("/v1/config")).corpo; assert.equal(c.duvidas.trabalhar[0].q, "Pergunta nova?"); for (const k of ["contatos", "empresa", "funcoes", "regras"]) assert.ok(c[k], k);
});
test("a fatura ligada em Sistema chega ao site, que fala dela; a taxa da empresa nunca", async () => {
  const regras = async () => (await navegador().get("/v1/config")).corpo.regras; assert.equal((await regras()).BILLING, false);
  await trocarRegras({ FATURA_LIGADA: true }); const r = await regras(); assert.equal(r.BILLING, true); assert.equal("COMPANY_FEE" in r, false);
});
