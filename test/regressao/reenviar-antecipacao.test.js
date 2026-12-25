/** 25/12/2026. A antecipação que voltou e saía de novo com menos ganhos descontava a taxa antiga inteira: a pessoa pagava taxa sobre o que não recebeu. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { marcarPixDevolvido } from "../../src/features/pagamentos/pix-manual.service.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
/** Duas missões de R$ 80,00 antecipadas juntas, com 2%, e devolvidas pelo banco. */
async function devolvida() {
  const [l, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()], missoes = [];
  for (const emHoras of [-30, -50]) {
    const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras, pessoas: [[a.conta, "presente"]] }); missoes.push(m.id);
    await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: l.conta.id, acao: "horas" }, t));
  }
  const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes }); assert.equal(r.status, 201, JSON.stringify(r.corpo));
  await marcarPixDevolvido(eq.conta, r.corpo.id, "O banco não encontrou esta chave.");
  return { a, eq, id: r.corpo.id, url: `/v1/equipe/dinheiro/repasses/${r.corpo.id}/reenviar` };
}
const valores = async (id) => { const r = await M.Repasse.findByPk(id); return [r.centavos, r.taxaCentavos]; };
const reter = async (eq) => M.Retencao.create({ ganhoId: (await M.Ganho.findOne()).id, motivo: "Em análise.", situacao: "analise", texto: "", por: eq.conta.id });

test("com menos ganhos, a taxa sai do valor que vai, com a porcentagem do pedido", async () => {
  const { eq, id, url } = await devolvida(); assert.deepEqual(await valores(id), [15_680, 320]);
  await reter(eq); await trocarRegras({ TAXA_ANTECIPACAO_PCT: 10 });
  const r = await eq.n.post(url); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(await valores(id), [7_840, 160]);
  const { detalhe } = await M.Auditoria.findOne({ where: { acao: "pix.reenviar" } }); assert.deepEqual([detalhe.centavos, detalhe.taxa], [7_840, 160]);
});
test("com todos os ganhos, o valor é o mesmo do pedido, também depois de trocar a regra", async () => {
  const { eq, id, url } = await devolvida(); await trocarRegras({ TAXA_ANTECIPACAO_PCT: 10 });
  assert.equal((await eq.n.post(url)).status, 200); assert.deepEqual(await valores(id), [15_680, 320]);
});
test("toque duplo e dois administradores juntos: o Pix volta para a fila uma vez só", async () => {
  const { eq, id, url } = await devolvida(), outro = await novaEquipe(); await reter(eq);
  const r = await Promise.all([eq.n.post(url), eq.n.post(url), outro.n.post(url), outro.n.post(url)]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409, 409]);
  assert.deepEqual(await valores(id), [7_840, 160]); assert.equal(await M.Ganho.count({ where: { repasseId: id } }), 1);
  assert.equal(await M.Auditoria.count({ where: { acao: "pix.reenviar" } }), 1); assert.match((await M.Repasse.findByPk(id)).idExterno, /-2$/);
});
