/** Aceitar a justificativa de uma falta e desfazer outra da mesma pessoa, ao mesmo tempo: nenhuma trava a outra, e as duas somem. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
test("justificativa e falta desfeita juntas, dez vezes", async () => {
  const e = await novaEmpresa(), eq = await novaEquipe(), E = "/v1/equipe/missoes";
  for (let vez = 0; vez < 10; vez++) {
    const a = await novoAutonomo(), ps = [];
    for (let i = 0; i < 2; i++) {
      const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -1, pessoas: [[a.conta, "confirmada"]] });
      assert.equal((await e.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/falta`)).status, 200); ps.push(await M.Participacao.findOne({ where: { missaoId: m.id } }));
    }
    const s = await M.Suspensao.findOne({ where: { participacaoId: ps[0].id } }); await s.update({ justificativa: { reason: "saude", text: "Fui ao pronto-socorro" } });
    const r = await Promise.all([eq.n.post(`${E}/suspensoes/${s.id}/decisao`, { decisao: "aceitar", motivo: "Atestado conferido" }), eq.n.post(`${E}/faltas/${ps[1].id}/desfazer`, { motivo: "A loja marcou a pessoa errada" })]);
    assert.deepEqual(r.map((x) => x.status), [200, 200], JSON.stringify(r.map((x) => x.corpo))); assert.equal(await M.Suspensao.count({ where: { contaId: a.conta.id, encerradaEm: null } }), 0);
  }
});
