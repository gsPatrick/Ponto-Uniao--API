/** Porta de cada rota. A lista vem dos roteadores: rota nova sem proteção falha aqui, sem ninguém lembrar de escrever teste. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, navegador, novaEmpresa, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";
import { endereco, todasAsRotas } from "../apoio/rotas.js";

before(subir); after(descer); beforeEach(limpar);
/** Abertas de propósito, com o porquê. Entrar aqui é uma decisão. */
const ABERTAS = [
  [/^\/v1\/acesso(\/(?!eu$|sair$).*)?$/, "entrar e criar conta"],
  [/^\/v1\/convites\/:token/, "o segredo está no link"], [/^\/v1\/fotos\/convite\/:token/, "o segredo está no link"],
  [/^\/v1\/(cep|cnpj)\//, "consulta pública, com limite"], [/^\/v1\/config$/, "textos públicos"], [/^\/v1\/avisos\/chave$/, "chave pública do push"],
  [/^\/v1\/caixa(\/|$)/, "caixa provisória: tem porta própria, com a senha da conta, e só existe com EMAIL_MODO=caixa"],
  [/^\/v1\/pagamentos\/aviso$/, "o banco assina o pedido"], [/^\/v1\/pagamentos\/aviso\/:credencial\/:segredo(\/pix)?$/, "o segredo está no endereço que só a Efí tem"],
];
/** A área pelo endereço. Rota nova em /v1/autonomo já nasce proibida para gestor. */
const DE_QUEM = [[/^\/v1\/(autonomo|missoes)(\/|$)/, "autonomo"], [/^\/v1\/empresa(\/|$)/, "gestor"], [/^\/v1\/equipe(\/|$)/, "equipe"]];
const donaDe = (modelo) => DE_QUEM.find(([x]) => x.test(modelo))?.[1];
const pedir = (n, { metodo, modelo }) => n[metodo](endereco(modelo), metodo === "get" ? undefined : {});
const todos = async () => ({ autonomo: (await novoAutonomo()).n, gestor: (await novaEmpresa()).n, equipe: (await novaEquipe()).n });

test("visitante não passa de nenhuma rota que não seja aberta de propósito", async () => {
  const rotas = todasAsRotas(), n = navegador(), passou = [];
  assert(rotas.length > 200, `só ${rotas.length} rotas encontradas`);
  for (const r of rotas.filter((x) => !ABERTAS.some(([a]) => a.test(x.modelo)))) { const { status } = await pedir(n, r); if (status !== 401) passou.push(`${r.metodo} ${r.modelo} respondeu ${status}`); }
  assert.deepEqual(passou, []);
  for (const [a, porque] of ABERTAS) assert(rotas.some((x) => a.test(x.modelo)), `${a} não existe mais: ${porque}`);
});
test("quem é de uma área não entra em nenhuma rota das outras", async () => {
  const quem = await todos(), passou = [];
  for (const r of todasAsRotas().filter((x) => donaDe(x.modelo))) for (const [tipo, n] of Object.entries(quem)) {
    if (tipo === donaDe(r.modelo)) continue;
    const { status } = await pedir(n, r); if (![401, 403].includes(status)) passou.push(`${tipo}: ${r.metodo} ${r.modelo} respondeu ${status}`);
  }
  assert.deepEqual(passou, []);
});
test("endereço ou corpo estranho nunca derruba uma rota", async () => {
  const quem = await todos(), caiu = [], estranhos = ["'; DROP TABLE contas; --", "\u0000", "9".repeat(300)];
  for (const r of todasAsRotas().filter((x) => !/^\/v1\/(eventos|avisos\/chave)$/.test(x.modelo))) { // eventos segura a conexão aberta, e a chave do push responde 503 sem configuração: os dois têm teste em avisos
    const urls = [endereco(r.modelo), ...(r.modelo.includes(":") ? estranhos.map((v) => r.modelo.replace(/:\w+/g, encodeURIComponent(v))) : [])];
    for (const url of urls) { const { status } = await quem[donaDe(r.modelo) ?? "autonomo"][r.metodo](url, r.metodo === "get" ? undefined : { id: [null], x: { $gt: "" } }); if (status >= 500) caiu.push(`${r.metodo} ${url.slice(0, 90)} respondeu ${status}`); }
  }
  assert.deepEqual(caiu, []);
});
