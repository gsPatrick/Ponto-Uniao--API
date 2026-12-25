/** 25/12/2026. Obrigatório quer dizer que não dá para desligar. O papel e a unidade continuam valendo no sino, no número, no celular e no e-mail. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { AVISOS, FIXOS_NO_SINO } from "../../src/config/conteudo/avisos.js";
import { avisar } from "../../src/features/avisos/avisar.service.js";
import { distribuir } from "../../src/features/avisos/avisos-distribuir.service.js";
import { entregar } from "../../src/features/avisos/avisos-entregar.service.js";
import { contarNovos } from "../../src/features/avisos/avisos-lista.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, novoGestor, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ESCOLHAS = ["vagas", "chegadas", "horas", "faturas"], LIGADO = { canalApp: true, canalCelular: true, canalEmail: true, silencio: false }, DESLIGADO = { canalApp: false, canalCelular: false, canalEmail: false };
const todas = (v) => Object.fromEntries(ESCOLHAS.map((e) => [e, v]));
/** Duas unidades, e em cada uma: horas para confirmar, fatura em aberto e um aviso guardado de cada tipo. Da empresa inteira: o encerramento e o limite. */
async function cenario() {
  const loja = await novaEmpresa({ unidades: ["Centro", "Norte"], limiteCentavos: 100 }), pessoa = await novoAutonomo(), nomes = new Map();
  const quem = { dono: loja, gerente: await novoGestor(loja.empresa, "gerente"), financeiro: await novoGestor(loja.empresa, "financeiro"),
    gerenteCentro: await novoGestor(loja.empresa, "gerente", loja.unidades[0].id), financeiroCentro: await novoGestor(loja.empresa, "financeiro", loja.unidades[0].id) };
  for (const [i, u] of loja.unidades.entries()) {
    const onde = { empresa: loja.empresa.id, unidade: u.id };
    const m = await novaMissao({ empresa: loja.empresa, unidade: u, emHoras: -30 - i * 8, pessoas: [[pessoa.conta, "finalizada", { valorCentavos: 8000 }]] }); nomes.set(`h${m.id}`, `conferir ${u.nome}`);
    const f = await M.Fatura.create({ empresaId: loja.empresa.id, unidadeId: u.id, competencia: "2026-11", vencimento: "2026-12-28", fechadaEm: agora(), totalCentavos: 5000, taxaCentavos: 0, situacao: "aberta" }); nomes.set(f.id, `fatura ${u.nome}`);
    await avisar({ ...onde, permissao: "horas", modelo: "horas-para-confirmar", dados: { missao: "Caixa" } });
    await avisar({ ...onde, permissao: "dinheiro", modelo: "fatura-fechou", dados: { mes: "Novembro" } });
  }
  await avisar({ empresa: loja.empresa.id, permissao: "conta", modelo: "empresa-encerrando" });
  const unidade = new Map(loja.unidades.map((u) => [u.id, u.nome]));
  for (const e of await M.Evento.findAll()) nomes.set(e.id, `${e.modelo} ${unidade.get(e.unidadeId) ?? "empresa"}`);
  for (const g of Object.values(quem)) await g.gestor.reload({ include: "empresa" });
  return { quem, nomes };
}
const escolher = (quem, p) => Promise.all(Object.values(quem).map(async (g) => { await M.Conta.update({ preferencias: p }, { where: { id: g.gestor.contaId } }); g.pessoa = await M.Conta.findByPk(g.gestor.contaId); }));
const nomeDe = (nomes, id) => (id[0] === "l" ? "limite" : nomes.get(id) ?? nomes.get(id.replace(/^e\d+-/, "")) ?? id);
const HORAS = (u) => [`conferir ${u}`, `horas-para-confirmar ${u}`], DINHEIRO = (u) => [`fatura-fechou ${u}`];
const GUARDADOS = {
  dono: ["horas-para-confirmar Centro", "horas-para-confirmar Norte", "fatura-fechou Centro", "fatura-fechou Norte", "empresa-encerrando empresa"],
  gerente: ["horas-para-confirmar Centro", "horas-para-confirmar Norte"], financeiro: ["fatura-fechou Centro", "fatura-fechou Norte"],
  gerenteCentro: ["horas-para-confirmar Centro"], financeiroCentro: ["fatura-fechou Centro"],
};
/** A fatura em aberto do sino é uma só, a mais nova: por isso o nome dela sai sem a unidade quando há duas. */
const PODEM = {
  dono: [...HORAS("Centro"), ...HORAS("Norte"), ...DINHEIRO("Centro"), ...DINHEIRO("Norte"), "empresa-encerrando empresa", "fatura", "limite"],
  gerente: [...HORAS("Centro"), ...HORAS("Norte")], financeiro: [...DINHEIRO("Centro"), ...DINHEIRO("Norte"), "fatura", "limite"],
  gerenteCentro: HORAS("Centro"), financeiroCentro: [...DINHEIRO("Centro"), "fatura Centro"],
};
for (const [nome, prefs, passa] of [["tudo ligado", { ...LIGADO, ...todas(true) }, () => true], ["tudo desligado", { ...DESLIGADO, ...todas(false) }, (x) => FIXOS_NO_SINO.includes(x.split(" ")[0]) || /^(conferir|fatura|limite)/.test(x)]]) {
  test(`sino e número: com ${nome}, cada um só vê o do papel e da unidade`, async () => {
    const { quem, nomes } = await cenario(); await escolher(quem, prefs);
    for (const [papel, g] of Object.entries(quem)) {
      const { itens, novos } = (await g.n.get("/v1/avisos")).corpo, viu = itens.map((i) => nomeDe(nomes, i.id)).map((x) => (papel === "financeiroCentro" ? x : x.replace(/^fatura (Centro|Norte)$/, "fatura")));
      const espera = PODEM[papel].filter(passa); assert.deepEqual(viu.sort(), [...espera].sort(), papel);
      assert.deepEqual([novos, (await g.n.get("/v1/avisos/novos")).corpo.novos, await contarNovos(g.pessoa, g.gestor)], Array(3).fill(espera.length), `${papel}: o número`);
    }
  });
}
test("celular e e-mail: cada aviso só vai para quem tem o papel e a unidade", async () => {
  const { quem, nomes } = await cenario(); await escolher(quem, { ...LIGADO, ...todas(true) }); while (await distribuir());
  const linhas = await M.Entrega.findAll();
  for (const canal of ["push", "email"]) for (const [papel, g] of Object.entries(quem)) assert.deepEqual(linhas.filter((l) => l.canal === canal && l.contaId === g.gestor.contaId).map((l) => nomes.get(l.eventoId)).sort(), [...GUARDADOS[papel]].sort(), `${canal}, ${papel}`);
});
test("quem perdeu o papel enquanto o aviso esperava não recebe mais", async () => {
  const { quem } = await cenario(); await escolher(quem, { ...LIGADO, ...todas(true) }); while (await distribuir());
  const g = quem.financeiro; await g.gestor.update({ papel: "gerente" }); enviados.length = 0; await entregar();
  const situacoes = (await M.Entrega.findAll({ where: { contaId: g.gestor.contaId } })).map((l) => l.erro);
  assert.deepEqual([...new Set(situacoes)], ["Esta pessoa não recebe mais."]); assert.equal(enviados.filter((e) => e.para === g.pessoa.email).length, 0);
  assert.equal(enviados.filter((e) => e.para === quem.financeiroCentro.pessoa.email).length, 1);
});
test("todo aviso criado para a empresa diz a permissão que ele pede", () => {
  const pasta = new URL("../../src/features/", import.meta.url);
  const faltam = readdirSync(pasta, { recursive: true }).filter((f) => f.endsWith(".js") && !f.endsWith("avisar.service.js")).flatMap((f) => readFileSync(new URL(f, pasta), "utf8").split("\n").filter((l) => /\bavisar\(\{.*\bempresa:/.test(l) && !/\bpermissao\b/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 90)}`));
  assert.deepEqual(faltam, []); assert.ok(Object.values(AVISOS).some((a) => a.fixo));
});
