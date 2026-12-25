/** Cada registro termina do jeito que nasceu, e o saldo da unidade tem duas partes que não se misturam. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { registrarDevolucao } from "../../../src/features/empresa-encerrar/encerrar.service.js";
import { caixa } from "../../../src/features/equipe-dinheiro/equipe-caixa.service.js";
import { fecharRepasses } from "../../../src/features/ganhos/repasse-semanal.service.js";
import { conferirPendentes } from "../../../src/features/pagamentos/conferir.service.js";
import { abrirPix } from "../../../src/features/pagamentos/pix.service.js";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { corrigirSaldo } from "../../../src/features/saldo/saldo-equipe.service.js";
import { lancar, parteQueCobre, partesDoSaldo, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { simulado, zerarSimulado } from "../../../src/providers/pagamentos/index.js";
import { regra } from "../../../src/config/regras.js";
import { taxaDe } from "../../../src/utils/taxa.js";
import { proximoRepasse } from "../../../src/utils/calendario.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, instante, somarDias } from "../../../src/utils/tempo.js";
import { subirGateway, zerarGateway } from "../../apoio/gateway.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

let f, credencial;
before(async () => { await subir(); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); zerarSimulado(); credencial = await zerarGateway(f); });
const BASE = "/v1/empresa/missoes", MIN = 6e4, tx = (fn) => M.sequelize.transaction(fn);
const por = (u, centavos, modo) => tx((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos, texto: "Pix", chave: randomUUID(), modo }, t));
const pedido = (u, extra) => ({ roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start: 8, hours: 4, seats: 1, ...extra });
const publicar = (n, u, extra) => n.post(BASE, pedido(u, extra), { "idempotency-key": randomUUID() });
/** Quanto custa um lugar, dito pelo servidor. */
async function custo(l) { const r = await publicar(l.n, l.unidades[0]); assert.equal(r.status, 201, JSON.stringify(r.corpo)); return -(await M.Movimento.findOne({ where: { tipo: "missao" } })).centavos; }
async function trabalhou(l, a, modo, emHoras = -30, centavos = 2000) {
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras, centavos, pagaAntes: true, modo, pessoas: [[a.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: l.conta.id, acao: "horas" }, t)); return m;
}
const noRepasse = async () => { adiantar(instante(proximoRepasse(diaEm(agora())), 12 * 60) - agora()); return fecharRepasses(); };

/** Deixa cada parte com um valor exato. */
const deixar = async (u, partes) => { for (const [modo, quero] of Object.entries(partes)) { const tem = await saldoDe(u.id, undefined, modo); await tx((t) => lancar({ unidadeId: u.id, tipo: "ajuste", centavos: quero - tem, texto: "x", chave: randomUUID(), podeFaltar: true, modo }, t)); } };

test("a parte antiga paga primeiro, a missão grava de onde saiu, e o que sobra volta para a mesma parte", async () => {
  const l = await novaEmpresa(), [u] = l.unidades; await por(u, 1e6); const um = await custo(l), nova = async () => { const r = await publicar(l.n, u); assert.equal(r.status, 201, JSON.stringify(r.corpo)); return M.Missao.findByPk(r.corpo.ids[0]); };
  await deixar(u, { manual: um, automatico: um * 3 }); assert.equal((await nova()).modo, "manual"); assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: um * 3 });
  const m = await nova(); assert.equal(m.modo, "automatico"); assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: um * 2 });
  await por(u, 1e6, "manual"); const c = await l.n.delete(`${BASE}/${m.id}`, { reason: "Mudança de planos" }); assert(c.status < 300, JSON.stringify(c.corpo)); assert.deepEqual(await partesDoSaldo(u.id), { manual: 1e6, automatico: um * 3 });
});
test("nenhuma parte cobre sozinha: não publica, e a tela diz o motivo antes e na hora", async () => {
  const l = await novaEmpresa(), [u] = l.unidades; await por(u, 1e6); const um = await custo(l); await deixar(u, { manual: um - 1, automatico: um - 1 });
  const r = await publicar(l.n, u); assert.deepEqual([r.status, r.corpo.error], [422, "saldo-insuficiente"]); assert.match(r.corpo.message, /duas partes.*Recarregue, ou publique com menos/); assert.doesNotMatch(r.corpo.message, /modo|gateway|manual|automátic|Efí/i); assert.equal(await M.Missao.count(), 1);
  assert.deepEqual(parteQueCobre({ manual: 5, automatico: 9 }, 5), { modo: "manual", falta: null }); assert.match(parteQueCobre({ manual: -5, automatico: 9 }, 10).falta, /não cobre/);
  const s = (await l.n.get("/v1/empresa/saldo")).corpo.units[0]; assert.equal(s.value, (2 * um - 2) / 100); assert.deepEqual(s.parts, { manual: (um - 1) / 100, automatico: (um - 1) / 100 });
});
test("a unidade com uma parte só não mostra partes na tela", async () => {
  const l = await novaEmpresa(); await por(l.unidades[0], 5000); assert.equal((await l.n.get("/v1/empresa/saldo")).corpo.units[0].parts, undefined);
});
test("no dia do repasse, quem tem ganho dos dois modos recebe dois Pix, cada um pela sua conta e uma vez só", async () => {
  const l = await novaEmpresa(), a = await novoAutonomo(); await trabalhou(l, a, "manual"); await trabalhou(l, a, "automatico", -40, 3000);
  await noRepasse(); await fecharRepasses(); adiantar(5 * MIN); await conferirPendentes();
  const rs = await M.Repasse.findAll({ order: ["modo"] }); assert.deepEqual(rs.map((r) => [r.modo, r.provedor, r.credencialId, r.centavos, r.situacao]), [["automatico", "efi", credencial.id, 12000, "pago"], ["manual", null, null, 8000, "pago"]]);
  assert.deepEqual(f.debitos.map((d) => d.valor), ["120.00"]); assert.deepEqual(simulado.envios.map((e) => e.centavos), [8000]);
});
test("antecipar ganhos dos dois modos: dois pedidos, a soma que a tela mostrou e a taxa de cada um", async () => {
  const l = await novaEmpresa(), a = await novoAutonomo(); const ms = [await trabalhou(l, a, "manual", -30, 1733), await trabalhou(l, a, "automatico", -40, 1777)], ids = ms.map((m) => m.id);
  const p = await a.n.get(`/v1/autonomo/antecipacoes/previa?missoes=${ids.join(",")}`);
  assert.equal(p.status, 200, JSON.stringify(p.corpo)); assert.equal(p.corpo.pixes, 2);
  const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: ids, visto: { fee: p.corpo.fee, ate: p.corpo.ate } }); assert.equal(r.status, 201, JSON.stringify(r.corpo)); assert.equal(r.corpo.outros.length, 1);
  const rs = await M.Repasse.findAll(); assert.equal(rs.length, 2); assert.equal(rs.reduce((t, x) => t + x.taxaCentavos, 0), Math.round(p.corpo.fee * 100)); assert.equal(rs.reduce((t, x) => t + x.centavos, 0), Math.round(p.corpo.net * 100));
});
test("dois Pix na antecipação: as taxas somadas são a de um pedido só, no centavo, em qualquer valor", async () => {
  const l = await novaEmpresa(), a = await novoAutonomo(), pct = regra.TAXA_ANTECIPACAO_PCT; let diferentes = 0;
  const ms = { manual: await trabalhou(l, a, "manual"), automatico: await trabalhou(l, a, "automatico", -40) }, ids = Object.values(ms).map((m) => m.id);
  for (const [x, y] of [[2525, 2525], [6932, 7108], [1025, 1025], [3375, 9975], [1, 5000], [5000, 1], [2550, 2575]]) {
    await M.Ganho.update({ centavos: x, repasseId: null }, { where: { modo: "manual" } }); await M.Ganho.update({ centavos: y, repasseId: null }, { where: { modo: "automatico" } }); await M.Repasse.destroy({ where: {} });
    const p = (await a.n.get(`/v1/autonomo/antecipacoes/previa?missoes=${ids.join(",")}`)).corpo, uma = taxaDe(x + y, pct); if (taxaDe(x, pct) + taxaDe(y, pct) !== uma) diferentes += 1;
    assert.deepEqual([p.total, p.fee, p.net].map((v) => Math.round(v * 100)), [x + y, uma, x + y - uma]); const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: ids, visto: { fee: p.fee, ate: p.ate } }); assert.equal(r.status, 201, JSON.stringify(r.corpo));
    const rs = await M.Repasse.findAll(); assert.equal(rs.length, 2); assert.equal(rs.reduce((t, z) => t + z.taxaCentavos, 0), uma, `${x} + ${y}`); assert.equal(rs.reduce((t, z) => t + z.centavos, 0), x + y - uma);
  }
  assert(diferentes > 0, "algum caso precisa mostrar a diferença de arredondar separado");
});
test("um Pix nunca junta os dois modos, e o banco recusa mesmo que o código deixe", async () => {
  const l = await novaEmpresa(), a = await novoAutonomo(); await trabalhou(l, a, "manual"); await trabalhou(l, a, "automatico", -40); const ganhos = await M.Ganho.findAll();
  await assert.rejects(tx((t) => abrirPix({ autonomo: a.autonomo, ganhos, tipo: "antecipado", dia: "2026-12-25" }, t)), /modos diferentes/);
  const r = await tx((t) => abrirPix({ autonomo: a.autonomo, ganhos: ganhos.filter((g) => g.modo === "manual"), tipo: "antecipado", dia: "2026-12-25" }, t));
  await assert.rejects(M.Ganho.update({ repasseId: r.id }, { where: { modo: "automatico" } }), /modo-diferente/); await assert.rejects(M.Missao.update({ modo: "manual" }, { where: { modo: "automatico" } }), /não muda/);
});
test("corrigir uma entrada mexe só na parte dela, e a devolução no encerramento zera as duas", async () => {
  const l = await novaEmpresa(), [u] = l.unidades, eq = await novaEquipe(); await por(u, 5000, "manual"); await por(u, 7000, "automatico");
  const alvo = await M.Movimento.findOne({ where: { modo: "automatico" } }); await corrigirSaldo(eq.conta, alvo.id, { valor: 10, motivo: "Valor errado" }, "c1", ""); assert.deepEqual(await partesDoSaldo(u.id), { manual: 5000, automatico: 6000 });
  await l.empresa.update({ encerramentoPedidoEm: agora() }); await registrarDevolucao(eq.conta, l.empresa.id, { valor: 110, comprovante: "E123" }, ""); assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: 0 });
});
test("uma parte devendo e a outra sobrando não somem na conta da unidade nem na do caixa", async () => {
  const l = await novaEmpresa({ unidades: ["Centro", "Norte"] }), [u] = l.unidades; await por(u, 5000, "automatico"); await tx((t) => lancar({ unidadeId: u.id, tipo: "ajuste", centavos: -5000, texto: "x", chave: randomUUID(), podeFaltar: true }, t));
  assert.equal(await saldoDe(u.id), 0); const r = await l.n.delete(`/v1/empresa/unidades/${u.id}`); assert.equal(r.corpo.error, "com-saldo", JSON.stringify(r.corpo));
  assert.equal((await caixa(["automatico"])).naoESeu, 50); assert.equal((await caixa(["manual"])).naoESeu, 0); const t = await caixa(); assert.deepEqual([t.empresas.saldo, t.empresas.devendo], [50, 50]);
});
test("a credencial trocada na mesma conta: o Pix que já existia continua, com a credencial nova", async () => {
  const { novaCredencial } = await import("../../apoio/gateway.js"); const l = await novaEmpresa(), a = await novoAutonomo(); await trabalhou(l, a, "automatico"); f.defeito = (p) => (p.caminho.startsWith("/v3") ? "cair-antes" : null); await noRepasse(); f.defeito = null;
  await credencial.update({ situacao: "antiga", antigaAte: new Date(+agora() + 864e5) }); await novaCredencial(f); adiantar(5 * MIN); await conferirPendentes(); adiantar(5 * MIN); await conferirPendentes(); assert.equal((await M.Repasse.findOne()).situacao, "pago"); assert.equal(f.debitos.length, 1);
});
