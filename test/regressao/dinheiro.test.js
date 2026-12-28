/** Erros de dinheiro que já aconteceram. Cada teste falha se o erro voltar. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fecharFaturas } from "../../src/features/faturas/fechar-faturas.service.js";
import { conferirPendentes } from "../../src/features/pagamentos/conferir.service.js";
import { adicionarSaldo } from "../../src/features/saldo/saldo-equipe.service.js";
import { zerarSimulado } from "../../src/providers/pagamentos/index.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { comprovar, SENHA, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const DIA = 864e5, R = "/v1/empresa/saldo/recargas";

// 25/12/2026: a recarga informada vencia sozinha três dias depois do prazo, como um boleto esquecido. Causa: a conferência só olhava a data.
test("a recarga que a empresa disse ter pago não vence enquanto a equipe não confere", async () => {
  const loja = await novaEmpresa(), { id } = (await loja.n.post(R, { unit: loja.unidades[0].id, value: 200 })).corpo; await comprovar(id); await loja.n.put(`${R}/${id}/informada`);
  adiantar(30 * DIA); await conferirPendentes(); assert.equal((await M.Cobranca.findByPk(id)).situacao, "aberta"); assert.equal((await loja.n.get(`${R}/${id}`)).corpo.fase, "conferencia");
});
// 25/12/2026: pedir para encerrar cancelava a recarga já paga, e a empresa sumia com dinheiro dela no caminho. Causa: o cancelamento pegava todas as abertas.
test("encerrar a empresa espera a recarga já paga, por mais tempo que ela demore", async () => {
  const loja = await novaEmpresa(); await loja.conta.update({ senhaHash: await guardarSenha(SENHA) }); const { id } = (await loja.n.post(R, { unit: loja.unidades[0].id, value: 200 })).corpo; await comprovar(id); await loja.n.put(`${R}/${id}/informada`); adiantar(8 * DIA);
  const r = await loja.n.post("/v1/empresa/encerramento", { senha: SENHA, confirmacao: "ENCERRAR" }); assert.equal(r.corpo.situacao, "pedido", JSON.stringify(r.corpo)); assert.deepEqual(r.corpo.pendencias.map((p) => p.id), ["recarga"]); assert.equal((await M.Cobranca.findByPk(id)).situacao, "aberta");
});
// 25/12/2026: a fatura cobrava 10% também de missão publicada antes de a taxa existir. Causa: a conta usava a taxa de hoje, e não a da missão.
test("a fatura usa a taxa que valia quando a missão foi publicada", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo();
  for (const [emHoras, taxaPct] of [[-30, 0], [-60, 10]]) { const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, taxaPct }); await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "finalizada", valorCentavos: 8000, horasOkEm: agora() }); }
  adiantar(32 * DIA); await fecharFaturas(); const f = await M.Fatura.findOne(); assert.deepEqual([f.taxaCentavos, f.totalCentavos], [800, 16800]);
});
// 25/12/2026: o gráfico de doze meses ficava zerado para quem paga com saldo. Causa: os meses passados vinham só das faturas.
test("o gasto dos meses passados aparece para quem paga com saldo, com a taxa", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(), eq = await novaEquipe(); await adicionarSaldo(eq.conta, { unidadeId: loja.unidades[0].id, valor: 100, motivo: "x" }, "g");
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, pagaAntes: true, taxaPct: 10 }); await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "finalizada", valorCentavos: 8000, horasOkEm: agora() });
  adiantar(40 * DIA); const { gastoPorMes } = await import("../../src/features/faturas/mes-atual.service.js"); const meses = await gastoPorMes({ ...loja.gestor.get(), empresaId: loja.empresa.id }, 0);
  assert.deepEqual(meses.filter((x) => x.valor).map((x) => [x.mes, x.valor]), [[m.dia.slice(0, 7), 88]]);
});
// 25/12/2026: a empresa bloqueada pela equipe lia "pague as faturas vencidas" sem dever nada. Causa: o texto era fixo em três lugares.
test("conta bloqueada: quem deve fatura antiga lê para pagar, e quem não deve lê o motivo e vai ao suporte", async () => {
  const loja = await novaEmpresa(), dia = new Date(Date.now() + 3 * DIA).toISOString().slice(0, 10), corpo = { unit: loja.unidades[0].id, roleId: "caixa", days: [dia], start: 9, hours: 4, seats: 1, bonus: 0, notes: "", needs: null, perks: [] };
  await loja.empresa.update({ situacao: "bloqueada", bloqueioOrigem: "equipe", motivo: "Endereço em análise" });
  const ler = async () => { const [p, v, e] = [await loja.n.post("/v1/empresa/missoes", corpo), await loja.n.post("/v1/empresa/missoes/previa", corpo), await loja.n.get("/v1/empresa/encerramento")]; assert.equal(p.corpo.error, "empresa-bloqueada", JSON.stringify(p.corpo)); return new Set([p.corpo.message, v.corpo.errors?.conta, e.corpo.pendencias.find((x) => x.id === "bloqueada")?.texto]); };
  assert.deepEqual([...await ler()], ["A conta está bloqueada. Motivo: Endereço em análise. Para voltar a publicar, fale com o suporte."], "o mesmo texto nos três lugares");
  await loja.empresa.update({ bloqueioOrigem: "divida", motivo: "Há fatura vencida sem pagamento." });
  const f = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2020-01", vencimento: "2020-02-28", fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" });
  assert.deepEqual([...await ler()], ["A conta está bloqueada. Para voltar a publicar, pague as faturas vencidas."], "a dívida antiga vale mesmo com a fatura desligada");
  await f.update({ situacao: "paga", pagaEm: agora() }); assert.deepEqual([...await ler()], ["A conta está bloqueada. Para voltar a publicar, fale com o suporte."]);
});
