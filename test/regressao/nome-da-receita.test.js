/** 26/12/2026: "BLOCO B TORRE I, II, III", da Receita, virava "Torre I, Ii, III" no cadastro da empresa. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { consultarCnpj } from "../../src/providers/brasilapi/index.js";

const real = globalThis.fetch; after(() => { globalThis.fetch = real; });
test("numeral e sigla com vírgula depois continuam em maiúsculas", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ razao_social: "LOJA DO BAIRRO S/A, FILIAL II", descricao_situacao_cadastral: "ATIVA", logradouro: "BLOCO B TORRE I, II, III", municipio: "SALVADOR", uf: "BA" }));
  const r = await consultarCnpj("99888777000166");
  assert.deepEqual([r.razao, r.endereco.rua], ["Loja do Bairro S/A, Filial II", "Bloco B Torre I, II, III"]);
});
