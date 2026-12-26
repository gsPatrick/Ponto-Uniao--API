/** 26/12/2026. `GET /v1/config` mandava alguns motivos só com o nome: renomeando "Outro", a tela não sabia qual abre o campo de escrever. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { FIXOS } from "../../src/config/conteudo/listas.js";
import { descer, limpar, navegador, novaEquipe, subir, trocarConteudo } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const NOVO = "Nenhum desses motivos";
test("Outro renomeado continua com o id, em toda lista que tem um", async () => {
  const { n } = await novaEquipe(); let listas = 0;
  for (const chave of ["motivos", "opcoes"]) {
    const com = Object.keys(FIXOS[chave]).filter((l) => FIXOS[chave][l].includes("outro")); listas += com.length;
    const r = await trocarConteudo(n, chave, (v) => ({ ...v, ...Object.fromEntries(com.map((l) => [l, v[l].map((i) => (i.id === "outro" ? { ...i, nome: NOVO } : i))])) })); assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const config = (await navegador().get("/v1/config")).corpo[chave];
    for (const l of com) { const item = config[l].find(([, nome]) => nome === NOVO); assert.equal(item[2] ?? item[0], "outro", l); if (item.length === 3) assert.equal(item[0], NOVO, `${l}: quem lê o formato antigo continua recebendo o nome`); }
  }
  assert.equal(listas, 8);
});
