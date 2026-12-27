/** 28/12/2026: a equipe pode trocar o nome da página de um texto legal, e o nome novo vale nos links e na folha de aceite. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, navegador, novaEquipe, novoAutonomo, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const nomes = (l) => l.map((x) => x.name);
test("o nome trocado aparece na configuração do site e no aceite; o endereço não muda", async () => {
  const e = await novaEquipe(), { n } = await novoAutonomo();
  const r = await trocarConteudo(e.n, "legal", (l) => { const v = structuredClone(l); v.versao = "0.9"; v.textos.termos.title = "Regras de uso"; v.textos["conta-propria"].title = "Você por conta própria"; return v; });
  assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 300));
  const { legal } = (await navegador().get("/v1/config")).corpo;
  assert.deepEqual(legal.links, [{ href: "/termos", name: "Regras de uso" }, { href: "/privacidade", name: "Política de privacidade" }, { href: "/conta-propria", name: "Você por conta própria" }]);
  assert.deepEqual(nomes((await n.get("/v1/termos")).corpo.textos), ["Regras de uso", "Política de privacidade", "Você por conta própria"]);
});
