/** O pagamento chega enquanto a equipe bloqueia. Em qualquer ordem, a fatura fica paga e o bloqueio da equipe vale. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { bloquearAtrasadas } from "../../src/features/faturas/bloqueio.service.js";
import { zerarSimulado } from "../../src/providers/pagamentos/index.js";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });

test("pagamento e bloqueio da equipe ao mesmo tempo: a conta termina bloqueada pela equipe", async () => {
  const eq = await novaEquipe();
  for (let i = 0; i < 10; i++) {
    const loja = await novaEmpresa({ modo: "fatura" }), f = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2020-01", vencimento: "2020-02-28", fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" });
    await bloquearAtrasadas(); const c = await loja.n.post(`/v1/empresa/faturas/${f.id}/cobranca`, { metodo: "pix" }); assert.equal(c.status, 201, JSON.stringify(c.corpo));
    const pagar = () => eq.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, {}), bloquear = () => eq.n.post(`/v1/equipe/dinheiro/empresas/${loja.empresa.id}/bloqueio`, { bloquear: true, motivo: "Endereço em análise" });
    const r = await Promise.all(i % 2 ? [pagar(), bloquear()] : [bloquear(), pagar()]); assert.deepEqual(r.map((x) => x.status), [200, 200], JSON.stringify(r.map((x) => x.corpo)));
    const e = await loja.empresa.reload(); assert.deepEqual([e.situacao, e.bloqueioOrigem, (await f.reload()).situacao], ["bloqueada", "equipe", "paga"]);
  }
});
test("reativar enquanto o pagamento chega: a dívida paga nunca deixa a empresa presa, e o bloqueio da equipe nunca se perde", async () => {
  const eq = await novaEquipe();
  for (let i = 0; i < 12; i++) {
    const equipe = i % 4 > 1, loja = await novaEmpresa({ modo: "fatura" }), id = loja.empresa.id, f = await M.Fatura.create({ empresaId: id, competencia: "2020-01", vencimento: "2020-02-28", fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" });
    await bloquearAtrasadas(); const c = await loja.n.post(`/v1/empresa/faturas/${f.id}/cobranca`, { metodo: "pix" }); assert.equal(c.status, 201, JSON.stringify(c.corpo));
    if (equipe) assert.equal((await eq.n.post(`/v1/equipe/dinheiro/empresas/${id}/bloqueio`, { bloquear: true, motivo: "Endereço em análise" })).status, 200);
    const mudar = (corpo) => eq.n.post(`/v1/equipe/contas/empresa/${id}/situacao`, corpo); assert.equal((await mudar({ situacao: "desativada", motivo: "Os documentos venceram." })).status, 200);
    const pagar = () => eq.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, {}), voltar = () => mudar({ situacao: "ativa" });
    const r = await Promise.all(i % 2 ? [pagar(), voltar()] : [voltar(), pagar()]); assert.deepEqual(r.map((x) => x.status), [200, 200], JSON.stringify(r.map((x) => x.corpo)));
    const e = await loja.empresa.reload(); assert.deepEqual([e.situacao, e.bloqueioOrigem, (await f.reload()).situacao], equipe ? ["bloqueada", "equipe", "paga"] : ["ativa", null, "paga"]);
  }
});
