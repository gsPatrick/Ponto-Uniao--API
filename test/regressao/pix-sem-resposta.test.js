/**
 * 25/12/2026, achado ao planejar a Efí. 1) O Pix ficou sem resposta, a pessoa trocou a chave, e o reenvio marcava "falhou": o valor voltava para a
 * carteira mesmo que o primeiro tivesse saído, e ela receberia duas vezes. 2) Com o servidor em modo manual, nenhum registro era conferido, nem o do gateway.
 */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { conferirPendentes } from "../../src/features/pagamentos/conferir.service.js";
import { abrirPix, enviar, travarCarteira } from "../../src/features/pagamentos/pix.service.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { provedorDe, simulado, zerarSimulado } from "../../src/providers/pagamentos/index.js";
import { cifrarTexto } from "../../src/utils/cripto.js";
import { adiantar } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

const banco = provedorDe({ provedor: "simulado" }), consultar = banco.consultarPix, MIN = 6e4;
before(subir); after(descer); beforeEach(async () => { banco.consultarPix = consultar; zerarSimulado(); await limpar(); });
/** Um Pix aberto, com um ganho dentro. `provedor` é quem cuida dele. */
async function aberto(provedor) {
  const l = await novaEmpresa(), a = await novoAutonomo(), m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -30, pessoas: [[a.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: l.conta.id, acao: "horas" }, t));
  const r = await M.sequelize.transaction(async (transaction) => abrirPix({ autonomo: await travarCarteira(a.conta.id, transaction), ganhos: await M.Ganho.findAll({ where: { contaId: a.conta.id }, transaction }), tipo: "semanal", dia: "2026-12-25" }, transaction));
  return { a, r: await r.update({ provedor }), trocar: (chave) => M.Autonomo.update({ pixCifrado: cifrarTexto(chave), pixTipo: "email" }, { where: { contaId: a.conta.id } }), preso: async () => (await M.Ganho.findOne({ where: { contaId: a.conta.id } })).repasseId === r.id };
}
test("o banco recebeu e não respondeu, e a chave mudou: o valor não volta para a carteira, e sai um Pix só", async () => {
  const c = await aberto("simulado"); simulado.pix = "cair-depois"; assert.equal(await enviar(c.r), "sem-resposta"); await c.trocar("nova@exemplo.com");
  // O banco ainda não acha o que recebeu, e na volta seguinte acha.
  banco.consultarPix = async () => ({ situacao: "desconhecido", motivo: "", em: null }); adiantar(3 * MIN); await conferirPendentes();
  await c.r.reload(); assert.equal(c.r.situacao, "enviando"); assert.equal(await c.preso(), true); assert.equal(await M.Auditoria.count({ where: { acao: "pix.falhou" } }), 0);
  banco.consultarPix = consultar; simulado.pix = "pago"; adiantar(3 * MIN); await conferirPendentes(); assert.equal((await c.r.reload()).situacao, "pago"); assert.equal(simulado.envios.length, 1); assert.equal(await c.preso(), true);
});
test("o banco nunca recebeu, e a chave mudou: sai uma vez, para a chave de agora e com o mesmo id", async () => {
  const c = await aberto("simulado"); simulado.pix = "cair-antes"; await enviar(c.r); await c.trocar("nova@exemplo.com"); simulado.pix = "pago"; adiantar(3 * MIN); await conferirPendentes(); await conferirPendentes();
  assert.deepEqual(simulado.envios.map((e) => [e.id, e.chave]), [[c.r.idExterno, "nova@exemplo.com"]]); await c.r.reload(); assert.deepEqual([c.r.situacao, c.r.chaveMascarada], ["pago", "no•••@exemplo.com"]);
});
test("sem chave nenhuma, o Pix espera e vira problema para a equipe, uma vez só", async () => {
  const c = await aberto("simulado"); await M.Autonomo.update({ pixCifrado: null }, { where: { contaId: c.a.conta.id } });
  for (let i = 0; i < 3; i++) { adiantar(3 * MIN); await conferirPendentes(); }
  assert.equal((await c.r.reload()).situacao, "enviando"); assert.equal(simulado.envios.length, 0); assert.equal(await c.preso(), true); assert.equal(await M.Auditoria.count({ where: { acao: "pagamento.problema.pix-sem-chave" } }), 1);
});
test("com o servidor em modo manual, o Pix e a recarga do banco são conferidos, e os manuais ficam com a equipe", async () => {
  const [doBanco, daEquipe, semNome] = [await aberto("simulado"), await aberto("manual"), await aberto(null)]; const u = await M.Unidade.findOne();
  const recarga = (provedor, n) => M.Cobranca.create({ empresaId: u.empresaId, unidadeId: u.id, metodo: "pix", centavos: 5000, codigo: "X", situacao: "aberta", idExterno: `cob-${n}`, venceEm: new Date(Date.now() + 864e5), pedidaPorNome: "Rui", provedor });
  const [paga, manual] = [await recarga("simulado", 1), await recarga(null, 2)]; for (const n of [1, 2]) simulado.cobrancas.set(`cob-${n}`, { situacao: "paga", centavos: 5000, em: null });
  adiantar(6 * MIN); const placar = await conferirPendentes(); assert.deepEqual(placar, { pix: 1, cobrancas: 1, falhas: 0 });
  assert.deepEqual([(await doBanco.r.reload()).situacao, (await daEquipe.r.reload()).situacao, (await semNome.r.reload()).situacao], ["pago", "enviando", "enviando"]); assert.deepEqual([(await paga.reload()).situacao, (await manual.reload()).situacao], ["paga", "aberta"]);
});
