/** O que é de um nunca abre para outro, mesmo com o endereço certo na mão. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, novoGestor, subir } from "../apoio/index.js";
import { endereco, todasAsRotas } from "../apoio/rotas.js";

before(subir); after(descer); beforeEach(limpar);
const NEGA = [400, 401, 403, 404, 409, 422];
/** Uma loja com tudo o que tem número próprio. */
async function lojaCheia() {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila"] }), a = await novoAutonomo({ nome: "Marca Secreta" }), [u] = loja.unidades;
  const missao = await novaMissao({ empresa: loja.empresa, unidade: u, taxaPct: 10, notas: "SEGREDO-DA-LOJA", pessoas: [[a.conta, "reservada"]] });
  const fatura = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2026-11", vencimento: "2026-12-28", fechadaEm: agora(), totalCentavos: 8800, taxaCentavos: 800, situacao: "aberta" });
  const recarga = await M.Cobranca.create({ empresaId: loja.empresa.id, unidadeId: u.id, metodo: "pix", centavos: 5000, venceEm: new Date(agora().getTime() + 864e5) });
  return { loja, a, u, missao, fatura, recarga };
}
const texto = ({ corpo }) => (Buffer.isBuffer(corpo) ? corpo.toString("latin1") : JSON.stringify(corpo) ?? "");
/** O número certo para cada endereço da área da empresa. */
const numeroDe = (modelo, x) => (/missoes/.test(modelo) ? x.missao.id : /faturas/.test(modelo) ? x.fatura.id : /recargas|cobrancas/.test(modelo) ? x.recarga.id : /unidades/.test(modelo) ? x.u.id : /gestores/.test(modelo) ? x.loja.gestor.id : x.a.conta.id);
async function tentar(n, x, rotas) {
  const abriu = [];
  for (const { metodo, modelo } of rotas) {
    const r = await n[metodo](endereco(modelo, { id: numeroDe(modelo, x), pessoa: x.a.conta.id, conta: x.a.conta.id }), metodo === "get" ? undefined : {});
    if (!NEGA.includes(r.status) || /SEGREDO-DA-LOJA|Marca Secreta/.test(texto(r))) abriu.push(`${metodo} ${modelo} respondeu ${r.status}`);
  }
  return abriu;
}
const daEmpresa = () => todasAsRotas().filter(({ modelo }) => modelo.startsWith("/v1/empresa/") && modelo.includes(":"));

test("outra empresa não vê nem mexe em missão, fatura, recarga, unidade e gestor alheios", async () => {
  // Favoritar e bloquear valem para qualquer pessoa, e a resposta não conta nada dela.
  const x = await lojaCheia(), outra = await novaEmpresa(), rotas = daEmpresa().filter(({ modelo }) => !/favoritos|bloqueados/.test(modelo));
  assert(rotas.length > 25, `${rotas.length} rotas`);
  assert.deepEqual(await tentar(outra.n, x, rotas), []);
  await x.missao.reload(); await x.fatura.reload(); await x.recarga.reload();
  assert.deepEqual([x.missao.canceladaEm, x.fatura.situacao, x.recarga.situacao, await M.Unidade.count({ where: { empresaId: x.loja.empresa.id, removidaEm: null } })], [null, "aberta", "aberta", 2]);
});
test("gerente de uma unidade não vê nem mexe na missão da outra", async () => {
  const x = await lojaCheia(), g = await novoGestor(x.loja.empresa, "gerente", x.loja.unidades[1].id);
  assert.deepEqual(await tentar(g.n, x, daEmpresa().filter(({ modelo }) => /missoes\/:id/.test(modelo))), []);
});
test("quem não é dono não mexe em dinheiro, pessoas nem conta da empresa", async () => {
  const x = await lojaCheia(), u = x.u.id, gerente = (await novoGestor(x.loja.empresa, "gerente")).n, financeiro = (await novoGestor(x.loja.empresa, "financeiro")).n;
  const nega = async (n, metodo, url, corpo) => { const { status } = await n[metodo](url, corpo); assert.equal(status, 403, `${metodo} ${url} respondeu ${status}`); };
  for (const url of ["/v1/empresa/faturas", "/v1/empresa/saldo", "/v1/empresa/estornos"]) await nega(gerente, "get", url);
  await nega(gerente, "post", "/v1/empresa/saldo/recargas", { unit: u, value: 200 });
  for (const n of [gerente, financeiro]) { await nega(n, "delete", `/v1/empresa/unidades/${u}`); await nega(n, "delete", `/v1/empresa/gestores/${x.loja.gestor.id}`, { senha: "x" }); await nega(n, "post", "/v1/empresa/encerramento", { senha: "x", confirmacao: "ENCERRAR" }); }
  await nega(financeiro, "post", `/v1/empresa/missoes/${x.missao.id}/pessoas/${x.a.conta.id}/falta`, {});
});
const LIDAS_POR_ELE = () => todasAsRotas().filter((r) => r.metodo === "get" && !/^\/v1\/(equipe|empresa|eventos|config|cep|cnpj)/.test(r.modelo));
test("um autônomo não vê, em nenhuma rota, o que é de outro", async () => {
  const x = await lojaCheia(), outro = await novoAutonomo(), vazou = [];
  for (const { modelo } of LIDAS_POR_ELE()) {
    const t = texto(await outro.n.get(endereco(modelo, { id: modelo.includes("missoes") ? x.missao.id : x.a.conta.id })));
    if ([x.a.autonomo.nome, x.a.conta.id, x.a.conta.email].some((s) => t.includes(s))) vazou.push(modelo);
  }
  assert.deepEqual(vazou, []);
});
test("a taxa da empresa não aparece em nenhuma rota que o autônomo abre", async () => {
  const x = await lojaCheia(), viu = []; let abertas = 0;
  await M.Participacao.update({ situacao: "finalizada", horasOkEm: agora(), valorCentavos: 8000 }, { where: { missaoId: x.missao.id } });
  const chaves = (o) => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => [k, ...chaves(v)]) : []);
  for (const { modelo } of LIDAS_POR_ELE()) {
    const r = await x.a.n.get(endereco(modelo, { id: x.missao.id, versao: "1" }));
    if (r.status !== 200) continue;
    abertas++;
    const achadas = chaves(Buffer.isBuffer(r.corpo) ? null : r.corpo).filter((k) => !(k === "fee" && /antecipacoes/.test(modelo))) // ali "fee" é a taxa que ele mesmo paga para antecipar
      .filter((k) => /^(taxa(Pct|Missao)?|fee|TAXA_MISSAO_PCT|COMPANY_FEE|prepaid|settled|pagaAntes)$/.test(k));
    if (achadas.length || /taxa do ponto uni/i.test(texto(r))) viu.push(`${modelo}: ${[...new Set(achadas)]}`);
  }
  assert(abertas > 20, `só ${abertas} rotas responderam`); assert.deepEqual(viu, []);
});
