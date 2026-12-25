/** A equipe procura as recargas de uma empresa pelo nome, pela razão social ou pelo CNPJ, com muitas recargas na lista. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../../apoio/index.js";

const U = "/v1/equipe/dinheiro/recargas", MUITAS = 6000;
let eq, acai, loja2;
const buscar = async (busca, resto = "") => { const r = await eq.n.get(`${U}?busca=${encodeURIComponent(busca)}${resto}`); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return r.corpo; };
const encher = (loja, quantas, informada) => M.sequelize.query(`INSERT INTO cobrancas (empresa_id, unidade_id, metodo, centavos, situacao, criado_em, vence_em, informada_em)
  SELECT :e, :u, 'pix', 20000, 'aberta', now() - n * interval '1 minute', now() + interval '3 days', ${informada ? "now() - n * interval '1 minute'" : "NULL"} FROM generate_series(1, :quantas) n`, { replacements: { e: loja.empresa.id, u: loja.unidades[0].id, quantas } });
before(async () => {
  await subir(); await limpar(); eq = await novaEquipe();
  acai = await novaEmpresa({ nome: "Açaí da Praça", razao: "Comércio São João Ltda", cnpj: "12345678000190" }); loja2 = await novaEmpresa({ nome: "Loja 2 100%", razao: "Varejo Sul", cnpj: "98765432000155" });
  await encher(acai, 45, true); await encher(acai, 5, false); await encher(loja2, 3, true);
  for (let i = 0; i < 20; i++) await encher(await novaEmpresa({ nome: `Outra ${i}`, razao: "Qualquer", cnpj: `2222222200${String(i).padStart(4, "0")}` }), MUITAS / 20, i % 2);
});
after(descer);

test("acha a empresa sem acento, com maiúscula, pela razão social e pelo CNPJ, inteiro ou em parte", async () => {
  for (const b of ["acai", "AÇAÍ praca", "sao joao", "COMÉRCIO", "12345678000190", "12.345.678/0001-90", "12 345 678 0001 90", "345.678", "acai 12345"]) { const r = await buscar(b); assert.deepEqual([r.total, new Set(r.itens.map((x) => x.empresa.id)).size, r.itens[0].empresa.id], [50, 1, acai.empresa.id], b); }
  assert.equal((await buscar("  ")).total, MUITAS + 53, "busca vazia traz tudo");
});
test("todas as palavras contam, símbolo vale como letra, e número curto não procura no CNPJ", async () => {
  for (const [b, total] of [["acai varejo", 0], ["não existe", 0], ["%", 3], ["_", 0], ["loja 2", 3], ["-", 0], ["' OR 1=1", 0], ["99999", 0]]) assert.equal((await buscar(b)).total, total, b);
});
test("a busca vale junto com a situação, e as páginas não repetem nem perdem recarga", async () => {
  const vistas = []; let cursor = "0", voltas = 0;
  while (cursor !== null) { const r = await buscar("acai", `&fase=conferencia&limite=20&cursor=${cursor}`); assert.equal(r.total, 45); assert.ok(r.itens.every((x) => x.fase === "conferencia")); vistas.push(...r.itens); cursor = r.proximo; voltas += 1; }
  assert.deepEqual([voltas, vistas.length, new Set(vistas.map((x) => x.id)).size], [3, 45, 45]); assert.deepEqual(vistas.map((x) => x.informadaEm), vistas.map((x) => x.informadaEm).toSorted(), "da que espera há mais tempo");
  assert.deepEqual(((r) => [r.itens.length, r.total, r.proximo])(await buscar("acai", "&cursor=500")), [0, 50, null], "depois do fim, o total continua certo");
});
test("busca longa demais é recusada, e só a equipe pesquisa", async () => {
  assert.equal((await eq.n.get(`${U}?busca=${"a".repeat(81)}`)).status, 400); assert.ok([401, 403, 404].includes((await acai.n.get(`${U}?busca=acai`)).status));
});
