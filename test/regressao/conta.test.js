/** Erros já corrigidos em conta, configurações e saída. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, somarDias, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);

// 25/12/2026: a tela de conta desativada manda ver ganhos, saldo e faturas, mas a API respondia 403 em todos.
// Causa: `contaAtiva` cobria a feature inteira, e não só o que grava.
test("com a conta desativada, a pessoa ainda vê o que ganhou e a empresa ainda paga o que deve, sem gravar mais nada", async () => {
  const p = await novoAutonomo(); await p.conta.update({ situacao: "desativada", motivo: "x" }); const A = "/v1/autonomo";
  for (const r of ["ganhos", "ganhos/extrato", "ganhos/extrato.csv", "ganhos/analise", "ganhos/informe?ano=2026", "contestacoes", "gastos", "pix"]) assert.equal((await p.n.get(`${A}/${r}`)).status, 200, r);
  for (const r of ["antecipacoes", "contestacoes", "gastos"]) assert.equal((await p.n.post(`${A}/${r}`, {})).corpo.error, "conta-desativada", r);
  assert.equal((await p.n.put(`${A}/pix`, {})).corpo.error, "conta-desativada");

  const { empresa, n } = await novaEmpresa(); const E = "/v1/empresa"; const dia = diaEm(agora());
  const f = await M.Fatura.create({ empresaId: empresa.id, competencia: dia.slice(0, 7), vencimento: somarDias(dia, 5), fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" });
  await empresa.update({ situacao: "desativada", motivo: "x" });
  for (const r of ["faturas", "faturas.csv", `faturas/${f.id}`, "contestacoes", "saldo", "estornos"]) assert.equal((await n.get(`${E}/${r}`)).status, 200, r);
  const c = await n.post(`${E}/faturas/${f.id}/cobranca`, { metodo: "boleto" }); assert.equal(c.status, 201, JSON.stringify(c.corpo));
  assert.equal((await n.put(`${E}/cobrancas/${c.corpo.id}/informada`)).status, 200);
  assert.equal((await n.post(`${E}/contestacoes`, {})).corpo.error, "conta-desativada"); assert.equal((await n.post(`${E}/saldo/recargas`, {})).corpo.error, "conta-desativada");
  const eq = await novaEquipe(); const pago = await eq.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, {}); assert.ok(pago.status < 300, JSON.stringify(pago.corpo));
  await Promise.all([f.reload(), empresa.reload()]); assert.deepEqual([f.situacao, empresa.situacao], ["paga", "desativada"], "pagar não reativa a conta");
});
