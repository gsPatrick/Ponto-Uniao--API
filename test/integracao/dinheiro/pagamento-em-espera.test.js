/** Boleto já pago à espera do banco, recargas em aberto e o dinheiro na saída da empresa. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { dinheiroBase } from "../../../src/features/faturas/faturas-base.service.js";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { zerarSimulado } from "../../../src/providers/pagamentos/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, mesDe } from "../../../src/utils/tempo.js";
import { comprovar, SENHA, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, somarDias, subir } from "../../apoio/index.js";

const DIA = 864e5, RECARGAS = "/v1/empresa/saldo/recargas";
before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
async function comFatura(extra) {
  const [loja, p] = [await novaEmpresa(extra), await novoAutonomo()], hoje = diaEm(agora());
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30 });
  const pessoa = await M.Participacao.create({ missaoId: m.id, contaId: p.conta.id, situacao: "finalizada", valorCentavos: 8000, horasOkEm: agora() });
  const fatura = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: mesDe(hoje), vencimento: somarDias(hoje, 10), fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" });
  await M.FaturaItem.create({ faturaId: fatura.id, participacaoId: pessoa.id, missaoId: m.id, minutos: 240, centavos: 8000, texto: "" });
  return { loja, fatura };
}
const pagar = async (id) => (await novaEquipe()).n.post(`/v1/pagamentos/simular/cobrancas/${id}`, {});

test("já paguei o boleto: ninguém gera outro código, todos os gestores veem, e o banco dá baixa", async () => {
  const { loja, fatura } = await comFatura(), fin = await novoGestor(loja.empresa, "financeiro"), url = `/v1/empresa/faturas/${fatura.id}`;
  const cobrar = (n, metodo) => n.post(`${url}/cobranca`, { metodo });
  const pix = (await cobrar(loja.n, "pix")).corpo; assert.equal((await loja.n.put(`/v1/empresa/cobrancas/${pix.id}/informada`)).corpo.error, "so-boleto");
  const boleto = (await cobrar(loja.n, "boleto")).corpo; assert.deepEqual([boleto.por, boleto.informadaEm, boleto.informadaPor], [loja.gestor.nome, null, ""]); assert.ok(boleto.criadaEm);
  const [a, b] = await Promise.all([loja.n, fin.n].map((n) => n.put(`/v1/empresa/cobrancas/${boleto.id}/informada`))); assert.deepEqual([a.status, b.status], [200, 200]); assert.equal(a.corpo.informadaPor, b.corpo.informadaPor);
  for (const metodo of ["pix", "boleto"]) { const r = await cobrar(fin.n, metodo); assert.deepEqual([r.status, r.corpo.error], [409, "pagamento-informado"]); assert.match(r.corpo.message, /informou que já pagou esta fatura/); }
  let f = (await fin.n.get(url)).corpo; assert.deepEqual([f.state, f.cobranca.id, f.cobranca.informadaPor], ["aberta", boleto.id, a.corpo.informadaPor], "informar não dá baixa");
  adiantar(1 * DIA); assert.equal((await loja.n.delete(`/v1/empresa/cobrancas/${boleto.id}/informada`)).corpo.informadaEm, null); assert.equal((await cobrar(fin.n, "pix")).status, 201);
  await loja.n.put(`/v1/empresa/cobrancas/${boleto.id}/informada`); await pagar(boleto.id);
  f = (await fin.n.get(url)).corpo; assert.deepEqual([f.state, f.method, f.cobranca], ["paga", "Boleto", null]); assert.equal((await loja.n.put(`/v1/empresa/cobrancas/${boleto.id}/informada`)).corpo.error, "ja-paga");
  assert.equal((await loja.n.put(`/v1/empresa/cobrancas/${pix.id}/informada`)).status, 422);
});
test("informado e nunca confirmado: continua na tela depois de vencer e, passado o prazo, dá para pagar de novo", async () => {
  const { loja, fatura } = await comFatura(), url = `/v1/empresa/faturas/${fatura.id}`; await fatura.update({ vencimento: diaEm(agora()) });
  const boleto = (await loja.n.post(`${url}/cobranca`, { metodo: "boleto" })).corpo; await loja.n.put(`/v1/empresa/cobrancas/${boleto.id}/informada`);
  adiantar(4.5 * DIA); const f = (await loja.n.get(url)).corpo; assert.ok(new Date(boleto.venceEm) < agora()); assert.deepEqual([f.state, f.cobranca.id], ["vencida", boleto.id]);
  assert.equal((await loja.n.post(`${url}/cobranca`, { metodo: "pix" })).status, 409);
  adiantar(1 * DIA); assert.equal((await loja.n.post(`${url}/cobranca`, { metodo: "pix" })).status, 201);
});
test("informar: só quem cuida do dinheiro e só da própria empresa e unidade", async () => {
  const { loja, fatura } = await comFatura({ unidades: ["Centro", "Vila"] }), outra = await novaEmpresa(), a = await novoAutonomo();
  const c = (await loja.n.post(`/v1/empresa/faturas/${fatura.id}/cobranca`, { metodo: "boleto" })).corpo, url = `/v1/empresa/cobrancas/${c.id}/informada`;
  const [gerente, finU] = [await novoGestor(loja.empresa, "gerente"), await novoGestor(loja.empresa, "financeiro", loja.unidades[0].id)];
  assert.deepEqual(await Promise.all([gerente, finU, outra, a].map(async (x) => (await x.n.put(url)).status)), [403, 404, 404, 401]);
});
test("recargas: todas as situações na resposta do saldo e na base, só do alcance, por trinta dias", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila"], modo: "saldo" }), [u, u2] = loja.unidades, finU = await novoGestor(loja.empresa, "financeiro", u2.id);
  const por = async (unit, value = 200) => (await loja.n.post(RECARGAS, { unit: unit.id, value })).corpo;
  const [um, outro, daVila] = [await por(u), await por(u, 300), await por(u2)]; assert.equal((await loja.n.post(RECARGAS, { unit: u.id, value: 200, method: "Boleto" })).status, 400, "só Pix");
  assert.equal((await por(u)).id, um.id, "o mesmo pedido continua, sem repetir");
  const ver = async (n = loja.n) => Object.fromEntries((await n.get("/v1/empresa/saldo")).corpo.recargas.map((r) => [r.id, r.fase]));
  assert.deepEqual(await ver(), { [um.id]: "aguardando", [outro.id]: "aguardando", [daVila.id]: "aguardando" }); assert.deepEqual(Object.keys(await ver(finU.n)), [daVila.id]);
  assert.equal((await dinheiroBase({ ...loja.gestor.get(), empresa: loja.empresa })).recargas.length, 3);
  await pagar(outro.id); assert.equal((await ver())[outro.id], "confirmada"); adiantar(5 * DIA); assert.equal((await ver())[um.id], "vencida"); adiantar(40 * DIA); assert.deepEqual(await ver(), {});
});
test("unidade com recarga já paga, mesmo depois do prazo, não é removida", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila"], modo: "saldo" }), [, vila] = loja.unidades;
  const c = (await loja.n.post(RECARGAS, { unit: vila.id, value: 200 })).corpo; await comprovar(c.id); await loja.n.put(`${RECARGAS}/${c.id}/informada`);
  adiantar(5 * DIA); assert.equal((await loja.n.delete(`/v1/empresa/unidades/${vila.id}`)).corpo.error, "recarga-aberta");
});
test("encerramento diz quanto volta e quanto falta pagar", async () => {
  const { loja } = await comFatura(); await M.sequelize.transaction((t) => lancar({ unidadeId: loja.unidades[0].id, tipo: "recarga", centavos: 5050, texto: "Pix", chave: "r" }, t));
  const r = (await loja.n.get("/v1/empresa/encerramento")).corpo; assert.deepEqual([r.situacao, r.devolver, r.pagar, r.podePedir], ["nenhum", 50.5, 80, true]); assert.deepEqual(r.pendencias.map((p) => p.id), ["fatura", "saldo"]);
});
test("encerrar espera a recarga já paga; as outras são canceladas, e o dinheiro atrasado não some", async () => {
  const loja = await novaEmpresa({ modo: "saldo" }), [u] = loja.unidades; await loja.conta.update({ senhaHash: await guardarSenha(SENHA) });
  const por = async (value) => (await loja.n.post(RECARGAS, { unit: u.id, value })).corpo, [paga, esquecida] = [await por(200), await por(300)];
  await comprovar(paga.id); await loja.n.put(`${RECARGAS}/${paga.id}/informada`);
  const r = await loja.n.post("/v1/empresa/encerramento", { senha: SENHA, confirmacao: "ENCERRAR" }); assert.equal(r.corpo.situacao, "pedido", JSON.stringify(r.corpo)); assert.deepEqual(r.corpo.pendencias.map((p) => p.id), ["recarga"]);
  const situacao = async (c) => (await M.Cobranca.findByPk(c.id)).situacao; assert.deepEqual([await situacao(paga), await situacao(esquecida)], ["aberta", "cancelada"]);
  await pagar(paga.id); const v = (await loja.n.get("/v1/empresa/encerramento")).corpo; assert.deepEqual([v.pendencias.map((p) => p.id), v.devolver], [["saldo"], 200]);
  await loja.empresa.update({ situacao: "encerrada" }); await pagar(esquecida.id);
  assert.equal(await M.Auditoria.count({ where: { acao: "pagamento.problema.recarga-de-encerrada", alvo: esquecida.id } }), 1); assert.equal(await M.Movimento.count({ where: { unidadeId: u.id } }), 1, "não entra em saldo de empresa encerrada");
});
