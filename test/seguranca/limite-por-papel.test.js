/** 25/12/2026. A base entregava ao gerente os dados de cobrança e o limite do mês. O financeiro de uma unidade via, e trocava, o limite da empresa inteira. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { copiaEmpresa } from "../../src/features/lgpd/copia-empresa.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, novoGestor, somarDias, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const COBRANCA = ["emailFatura", "pagamento", "pedido", "separar"], TODOS = [...COBRANCA, "limite"];
const VE = { dono: TODOS, financeiro: TODOS, gerente: [], gerenteCentro: [], financeiroCentro: COBRANCA };
const dele = (dados, papel) => assert.deepEqual(TODOS.filter((k) => k in dados), TODOS.filter((k) => VE[papel].includes(k)), papel);
async function cenario(limite = 4321) {
  const loja = await novaEmpresa({ unidades: ["Centro", "Norte"], limiteCentavos: limite * 100, emailFatura: "cobranca-marcada@exemplo.com", pedido: "PO-MARCADO" }), { empresa, unidades: [u] } = loja;
  return { empresa, u, quem: { dono: loja, financeiro: await novoGestor(empresa, "financeiro"), gerente: await novoGestor(empresa, "gerente"), gerenteCentro: await novoGestor(empresa, "gerente", u.id), financeiroCentro: await novoGestor(empresa, "financeiro", u.id) } };
}
const certo = (r) => { assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 300)); return r.corpo; };

test("base e dados da empresa: cada papel só recebe a parte da cobrança que cuida", async () => {
  const { quem } = await cenario();
  for (const [papel, { n }] of Object.entries(quem)) for (const url of ["/v1/empresa/base", "/v1/empresa"]) {
    const corpo = certo(await n.get(url)), dados = corpo.settings ?? corpo, tudo = JSON.stringify(corpo);
    dele(dados, papel); assert.ok("autoHoras" in dados && "modo" in dados, papel);
    for (const [marca, campo] of [["cobranca-marcada", "emailFatura"], ["PO-MARCADO", "pedido"], ['"4321"', "limite"]]) assert.equal(tudo.includes(marca), VE[papel].includes(campo), `${papel}, ${url}: ${campo}`);
  }
});
test("prévia: todos sabem se passa do limite, e só quem cuida do dinheiro da empresa toda vê os valores", async () => {
  const { empresa, u, quem } = await cenario(1), amanha = somarDias(diaEm(agora()), 1), noMes = amanha.slice(0, 7) === diaEm(agora()).slice(0, 7);
  const ver = async (papel) => certo(await quem[papel].n.post("/v1/empresa/missoes/previa", { roleId: "caixa", unit: u.id, days: [amanha], start: 8, hours: 4, seats: 2 }));
  for (const papel of ["dono", "gerente", "gerenteCentro"]) { const v = await ver(papel); assert.equal(v.passaDoLimite, noMes, papel); assert.deepEqual(["limit" in v, "over" in v], [papel === "dono", papel === "dono"], papel); }
  await M.Empresa.update({ limiteCentavos: 0 }, { where: { id: empresa.id } }); assert.equal((await ver("gerente")).passaDoLimite, false);
});
test("trocar a cobrança: só quem cuida do dinheiro da empresa toda", async () => {
  const { empresa, quem } = await cenario(), url = "/v1/empresa/cobranca";
  const TROCAS = { limite: "9", emailFatura: "outro@exemplo.com", pagamento: "pix", pedido: "PO-2", separar: true, autoHoras: "48", modo: "saldo" }, antes = (await M.Empresa.findByPk(empresa.id)).toJSON();
  for (const papel of ["financeiroCentro", "gerente", "gerenteCentro"]) for (const [campo, valor] of Object.entries(TROCAS)) assert.equal((await quem[papel].n.patch(url, { [campo]: valor })).status, 403, `${papel}, ${campo}`);
  assert.deepEqual((await M.Empresa.findByPk(empresa.id)).toJSON(), antes);
  assert.equal(certo(await quem.financeiro.n.patch(url, { limite: "9" })).limite, "9");
});
test("limite do mês no sino: quem cuida de uma unidade só não vê a comparação com a empresa inteira", async () => {
  const { empresa, u, quem } = await cenario(1), pessoa = await novoAutonomo(); await novaMissao({ empresa, unidade: u, emHoras: -0.1, pessoas: [[pessoa.conta, "presente"]] });
  for (const [papel, { n }] of Object.entries(quem)) assert.equal(certo(await n.get("/v1/avisos")).itens.some((i) => i.kind === "limite"), VE[papel].includes("limite"), papel);
});
test("cópia dos dados: o financeiro de uma unidade não leva o limite, e o gerente não leva a cobrança", async () => {
  const { quem } = await cenario();
  for (const [papel, g] of Object.entries(quem)) { await g.gestor.reload({ include: "empresa" }); const c = await copiaEmpresa(g.conta, g.gestor); dele(c.cobranca ?? c.configuracoes ?? {}, papel); assert.equal(JSON.stringify(c).includes("cobranca-marcada"), VE[papel].length > 0, papel); }
});
