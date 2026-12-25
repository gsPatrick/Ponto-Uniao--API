/** Regressão: aceitar a justificativa de uma falta precisa encurtar a suspensão da falta seguinte. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r) => { assert.equal(r.status, 200, JSON.stringify(r.corpo)); return r.corpo; };
const horas = (s) => (s.fimEm - s.inicioEm) / 36e5;
async function duasFaltas() {
  const e = await novaEmpresa(), a = await novoAutonomo(), eq = await novaEquipe(), ss = [];
  for (let i = 0; i < 2; i++) {
    const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -1, pessoas: [[a.conta, "confirmada"]] });
    ok(await e.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/falta`));
    ss.push(await M.Suspensao.findOne({ where: { participacaoId: (await M.Participacao.findOne({ where: { missaoId: m.id } })).id } }));
  }
  await ss[0].update({ justificativa: { motivo: "saude", texto: "Fui ao pronto-socorro" } });
  assert.deepEqual(ss.map(horas), [24, 72]);
  return { ss, decidir: async (decisao) => ok(await eq.n.post(URL(ss[0].id), { decisao, motivo: "Atestado conferido pela equipe" })) };
}
const URL = (id) => `/v1/equipe/missoes/suspensoes/${id}/decisao`;
test("primeira falta justificada: a segunda cai de 72 para 24 horas", async () => {
  const c = await duasFaltas(); await c.decidir("aceitar");
  await Promise.all(c.ss.map((s) => s.reload())); assert.equal(c.ss[0].encerradaMotivo, "justificada"); assert.equal(horas(c.ss[1]), 24);
  assert.equal((await M.Auditoria.findOne({ where: { acao: "suspensao.aceitar" } })).detalhe.encurtadas, 1);
});
test("justificativa negada: a segunda continua em 72 horas", async () => {
  const c = await duasFaltas(); await c.decidir("negar"); await c.ss[1].reload(); assert.equal(horas(c.ss[1]), 72);
});
