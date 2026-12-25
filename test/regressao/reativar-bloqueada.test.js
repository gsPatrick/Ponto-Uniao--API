/** 25/12/2026: desativar e reativar uma empresa apagava o bloqueio, e ela voltava a publicar sem ninguém liberar. Causa: só havia um lugar para o motivo e a situação. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { down, up } from "../../migrations/055-bloqueio-guardado.js";
import { bloquearAtrasadas } from "../../src/features/faturas/bloqueio.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { zerarSimulado } from "../../src/providers/pagamentos/index.js";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const AUTOMATICO = "Há fatura vencida sem pagamento.", MOTIVO = "Endereço em análise", POR_QUE = "Os documentos venceram.";
const cenario = async () => {
  const loja = await novaEmpresa({ modo: "fatura" }), eq = await novaEquipe(), id = loja.empresa.id;
  return {
    loja, eq, id, fatura: await M.Fatura.create({ empresaId: id, competencia: "2020-01", vencimento: "2020-02-28", fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" }),
    estado: async () => { const e = await loja.empresa.reload(); return [e.situacao, e.bloqueioOrigem, e.motivo]; },
    bloqueio: (corpo) => eq.n.post(`/v1/equipe/dinheiro/empresas/${id}/bloqueio`, corpo),
    situacao: async (s) => { const r = await eq.n.post(`/v1/equipe/contas/empresa/${id}/situacao`, { situacao: s, ...(s === "desativada" && { motivo: POR_QUE }) }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return r.corpo; },
  };
};
test("bloqueada pela equipe volta bloqueada, diz por quê, e só sai com motivo na auditoria", async () => {
  const c = await cenario(); await c.bloqueio({ bloquear: true, motivo: MOTIVO }); const off = await c.situacao("desativada"); assert.deepEqual([off.situacao, off.motivo, off.voltouBloqueada], ["desativada", POR_QUE, false]);
  assert.equal((await c.loja.n.get("/v1/empresa")).corpo.contaMotivo, POR_QUE); assert.deepEqual((await c.eq.n.get(`/v1/equipe/contas/empresa/${c.id}`)).corpo.bloqueioGuardado, { origem: "equipe", motivo: MOTIVO });
  await c.fatura.update({ situacao: "paga", pagaEm: agora() }); const on = await c.situacao("ativa");
  assert.deepEqual([on.situacao, on.origem, on.motivo, on.voltouBloqueada, on.avisoDoBloqueio], ["bloqueada", "equipe", MOTIVO, true, `A conta está bloqueada. Motivo: ${MOTIVO}. Para voltar a publicar, fale com o suporte.`]); assert.deepEqual(await c.estado(), ["bloqueada", "equipe", MOTIVO]);
  const a = await M.Auditoria.findOne({ where: { acao: "conta.reativar", alvo: c.id } }); assert.deepEqual([a.detalhe.voltou, a.detalhe.origem, a.detalhe.motivoDoBloqueio], ["bloqueada", "equipe", MOTIVO]);
  assert.equal(await M.Evento.count({ where: { titulo: "Sua conta voltou" } }), 0); assert.equal(await M.Evento.count({ where: { titulo: "Sua conta voltou, mas não pode publicar" } }), 1); assert.match(enviados.at(-1).assunto, /não pode publicar/);
  for (const corpo of [{ bloquear: false }, { bloquear: false, motivo: "ok" }]) assert.equal((await c.bloqueio(corpo)).status, 400); assert.equal((await c.bloqueio({ bloquear: false, motivo: "Endereço conferido" })).status, 200); assert.deepEqual(await c.estado(), ["ativa", null, ""]);
  assert.equal((await M.Auditoria.findOne({ where: { acao: "empresa.liberar", alvo: c.id } })).detalhe.motivo, "Endereço conferido"); await c.situacao("desativada"); assert.equal((await c.situacao("ativa")).situacao, "ativa", "já liberada, não volta bloqueada");
});
test("bloqueada por dívida: volta se ainda deve, e pagar solta; não volta se pagou enquanto estava desativada", async () => {
  const c = await cenario(); await bloquearAtrasadas(); await c.situacao("desativada"); const on = await c.situacao("ativa"); assert.deepEqual([on.situacao, on.origem, on.motivo], ["bloqueada", "divida", AUTOMATICO]); assert.match(on.avisoDoBloqueio, /pague as faturas vencidas/);
  await c.situacao("desativada"); await c.fatura.update({ situacao: "paga", pagaEm: agora() }); const livre = await c.situacao("ativa"); assert.deepEqual([livre.situacao, livre.origem, livre.voltouBloqueada], ["ativa", null, false]); assert.deepEqual(await c.estado(), ["ativa", null, ""]);
  assert.equal((await M.Auditoria.findOne({ where: { acao: "conta.reativar", alvo: c.id }, order: [["id", "DESC"]] })).detalhe.dividaPaga, true);
});
test("aceitar o pedido de revisão também devolve o bloqueio, e a resposta avisa a equipe", async () => {
  const c = await cenario(); await c.bloqueio({ bloquear: true, motivo: MOTIVO }); await c.situacao("desativada");
  const p = (await c.loja.n.post("/v1/conta/revisao", { texto: "Podem rever, por favor?" })).corpo;
  const r = await c.eq.n.post(`/v1/equipe/revisoes/${p.id}/decisao`, { aceita: true, resposta: "Pode voltar." }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.deepEqual([r.corpo.conta.situacao, r.corpo.conta.voltouBloqueada, r.corpo.conta.motivo], ["bloqueada", true, MOTIVO]); assert.deepEqual(await c.estado(), ["bloqueada", "equipe", MOTIVO]);
});
test("a migração recupera, das já desativadas, o bloqueio que a auditoria mostra", async () => {
  const B = (motivo) => ["empresa.bloquear", { motivo }], L = ["empresa.liberar", {}], D = (de) => ["conta.desativar", { area: "empresa", de }], R = ["conta.reativar", {}], DESFAZER = new Error("desfazer"), lojas = [];
  const casos = [["equipe", [B(MOTIVO), D("bloqueada")], "equipe", MOTIVO], ["bloqueou de novo", [B("antigo"), L, B(MOTIVO), D("bloqueada")], "equipe", MOTIVO], ["voltou sem ninguém liberar e parou outra vez", [B(MOTIVO), D("bloqueada"), R, D("ativa")], "equipe", MOTIVO],
    ["dívida", [D("bloqueada")], "divida", AUTOMATICO], ["liberada e depois dívida", [B(MOTIVO), L, D("bloqueada")], "divida", AUTOMATICO], ["liberada", [B(MOTIVO), L, D("ativa")], null, ""], ["nunca bloqueada", [D("ativa")], null, ""], ["sem histórico", [], null, ""]];
  for (const [nome, acoes, origem, motivo] of casos) { const { empresa } = await novaEmpresa(); await empresa.update({ situacao: "desativada", motivo: POR_QUE }); lojas.push([empresa.id, origem, motivo, nome]); for (const [i, [acao, detalhe]] of acoes.entries()) await M.Auditoria.create({ acao, alvo: empresa.id, detalhe, em: new Date(agora() - (9 - i) * 1000) }); }
  const { empresa: livre } = await novaEmpresa(); await M.Auditoria.create({ acao: "empresa.bloquear", alvo: livre.id, detalhe: { motivo: MOTIVO } }); lojas.push([livre.id, null, "", "ativa não muda"]);
  await assert.rejects(M.sequelize.transaction(async (transaction) => {
    const sql = (t) => M.sequelize.query(t, { transaction }); await down(sql); await up(sql); const [l] = await sql("SELECT id, situacao, motivo, bloqueio_origem, bloqueio_motivo FROM empresas"), lido = new Map(l.map((x) => [x.id, x]));
    for (const [id, origem, motivo, nome] of lojas) assert.deepEqual([lido.get(id).bloqueio_origem, lido.get(id).bloqueio_motivo], [origem, motivo], nome); assert.ok(l.filter((x) => x.situacao === "desativada").every((x) => x.motivo === POR_QUE)); throw DESFAZER;
  }), DESFAZER);
});
