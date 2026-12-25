/** 25/12/2026: pagar a última fatura vencida soltava também a empresa que a equipe tinha bloqueado. Causa: nada dizia quem bloqueou. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { down, up } from "../../migrations/035-origem-do-bloqueio.js";
import { bloquearAtrasadas } from "../../src/features/faturas/bloqueio.service.js";
import { creditar } from "../../src/features/faturas/creditos.service.js";
import { zerarSimulado } from "../../src/providers/pagamentos/index.js";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const AUTOMATICO = "Há fatura vencida sem pagamento.";

const cenario = async () => {
  const loja = await novaEmpresa({ modo: "fatura" }), eq = await novaEquipe();
  const fatura = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2020-01", vencimento: "2020-02-28", fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" });
  const estado = async () => { const e = await loja.empresa.reload(); return [e.situacao, e.bloqueioOrigem, e.motivo]; };
  const equipe = (corpo) => eq.n.post(`/v1/equipe/dinheiro/empresas/${loja.empresa.id}/bloqueio`, corpo);
  const pagar = async () => {
    const c = await loja.n.post(`/v1/empresa/faturas/${fatura.id}/cobranca`, { metodo: "pix" }); assert.equal(c.status, 201, JSON.stringify(c.corpo));
    assert.equal((await eq.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, {})).corpo.resultado, "paga"); assert.equal((await fatura.reload()).situacao, "paga");
  };
  return { loja, fatura, estado, equipe, pagar };
};
test("bloqueio automático por dívida sai sozinho quando a fatura é paga", async () => {
  const { estado, pagar } = await cenario(); await bloquearAtrasadas(); assert.deepEqual(await estado(), ["bloqueada", "divida", AUTOMATICO]);
  await pagar(); assert.deepEqual(await estado(), ["ativa", null, ""]);
});
test("empresa bloqueada pela equipe paga a fatura e continua bloqueada, até a equipe liberar", async () => {
  for (const motivo of ["Endereço em análise", AUTOMATICO]) {
    const { estado, equipe, pagar } = await cenario(); assert.equal((await equipe({ bloquear: true, motivo })).corpo.origem, "equipe");
    await pagar(); assert.deepEqual(await estado(), ["bloqueada", "equipe", motivo], "nem com o motivo igual ao automático"); assert.equal(await M.Evento.count({ where: { titulo: "Conta liberada" } }), 0);
    const r = await equipe({ bloquear: false, motivo: "Endereço conferido" }); assert.deepEqual([r.corpo.situacao, r.corpo.origem], ["ativa", null]); await limpar();
  }
});
test("bloqueada por dívida, a equipe bloqueia por cima, e pagar não solta", async () => {
  const { loja, estado, equipe, pagar } = await cenario(); await bloquearAtrasadas();
  const r = await equipe({ bloquear: true, motivo: "Endereço em análise" }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); await pagar(); assert.deepEqual(await estado(), ["bloqueada", "equipe", "Endereço em análise"]);
  assert.equal((await M.Auditoria.findOne({ where: { acao: "empresa.bloquear", alvo: loja.empresa.id } })).detalhe.antes, "divida");
  const outra = await equipe({ bloquear: true, motivo: "Outro motivo" }); assert.deepEqual([outra.status, outra.corpo.message], [409, "Esta empresa já está bloqueada pela equipe."]);
});
test("o crédito que zera a fatura solta a dívida, e nunca o bloqueio da equipe", async () => {
  for (const [origem, fica] of [["divida", "ativa"], ["equipe", "bloqueada"], [null, "bloqueada"]]) {
    const { loja, fatura } = await cenario(); await loja.empresa.update({ situacao: "bloqueada", motivo: AUTOMATICO, bloqueioOrigem: origem });
    const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30 }), contestacao = { id: "c0ffee00-0000-4000-8000-000000000001", faturaId: fatura.id, creditoCentavos: 8000 };
    await M.sequelize.transaction(async (transaction) => { const e = await M.Empresa.findByPk(loja.empresa.id, { lock: true, transaction }); await creditar(e, contestacao, { missao: m.id, unidade: loja.unidades[0].id, detalhe: "x" }, transaction); });
    assert.equal((await fatura.reload()).situacao, "paga"); assert.equal((await loja.empresa.reload()).situacao, fica, `origem ${origem}`); await limpar();
  }
});
test("a tela da empresa recebe quem bloqueou, e o texto da equipe traz a fatura à parte", async () => {
  const { loja, equipe } = await cenario(); await equipe({ bloquear: true, motivo: "Endereço em análise" });
  const e = (await loja.n.get("/v1/empresa")).corpo; assert.deepEqual([e.conta, e.contaOrigem], ["bloqueada", "equipe"]);
  const p = (await loja.n.get("/v1/empresa/encerramento")).corpo.pendencias.find((x) => x.id === "bloqueada");
  assert.equal(p.texto, "A conta está bloqueada. Motivo: Endereço em análise. Para voltar a publicar, fale com o suporte. Também há fatura vencida em aberto.");
});
test("a migração reconhece as empresas já bloqueadas, e na dúvida fica com a equipe", async () => {
  const casos = [["automático", AUTOMATICO, [], "divida"], ["equipe com texto igual", AUTOMATICO, ["empresa.bloquear"], "equipe"], ["equipe liberou e depois a dívida bloqueou", AUTOMATICO, ["empresa.bloquear", "empresa.liberar"], "divida"], ["outro motivo sem histórico", "Endereço em análise", [], "equipe"], ["sem motivo", "", [], "equipe"]];
  const DESFAZER = new Error("desfazer"), lojas = [];
  for (const [nome, motivo, acoes, espera] of casos) {
    const { empresa } = await novaEmpresa(); await empresa.update({ situacao: "bloqueada", motivo }); lojas.push([empresa.id, espera, nome]);
    for (const [i, acao] of acoes.entries()) await M.Auditoria.create({ acao, alvo: empresa.id, detalhe: {}, em: new Date(agora() - (9 - i) * 1000) });
  }
  const { empresa: livre } = await novaEmpresa(); lojas.push([livre.id, null, "ativa"]);
  await assert.rejects(M.sequelize.transaction(async (transaction) => {
    const sql = (t) => M.sequelize.query(t, { transaction }); await down(sql); await up(sql);
    const [linhas] = await sql("SELECT id, bloqueio_origem FROM empresas"), lido = new Map(linhas.map((l) => [l.id, l.bloqueio_origem]));
    for (const [id, espera, nome] of lojas) assert.equal(lido.get(id), espera, nome);
    throw DESFAZER;
  }), DESFAZER);
});
