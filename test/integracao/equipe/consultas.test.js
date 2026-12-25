/** Tudo o que a tela do painel mostra vem da API: registro, motivos, efeito da suspeita, faltas, ficha da conta, livro do saldo, filas e buscas. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";
import { LUGAR, mandarCarteira, novaTurma } from "../../apoio/turmas.js";

before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const NOTA = "As datas não batem com o contrato", MOTIVO = "A loja marcou a pessoa errada", E = "/v1/equipe";
async function cena() {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades, a = await novoAutonomo(), eq = await novaEquipe();
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 20_000, texto: "Pix", chave: randomUUID() }, t));
  const nova = (emHoras, situacao = "confirmada") => novaMissao({ empresa: e.empresa, unidade: u, emHoras, pagaAntes: true, taxaPct: 10, pessoas: [[a.conta, situacao]] });
  const falta = async () => { const m = await nova(-1); ok(await e.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/falta`)); return M.Participacao.findOne({ where: { missaoId: m.id } }); };
  const ver = async (url) => ok(await eq.n.get(`${E}${url}`));
  const suspeita = async () => { await mandarCarteira(a, ["caixa"]); const c = await M.Carteira.findOne({ where: { situacao: "analise" } }); ok(await eq.n.post(`${E}/carteiras/${c.id}/decisao`, { decisao: "recusar", recusa: "suspeita", nota: NOTA })); };
  return { ...e, u, a, eq, nova, falta, ver, suspeita };
}
test("os motivos de recusa vêm prontos, com o que a pessoa lê e se o anterior volta", async () => {
  const { itens, notaMin } = await (await cena()).ver("/recusas"); assert.equal(notaMin, 10); assert.deepEqual(itens.map((r) => [r.grupo, r.devolve]), [["envio", true], ["envio", true], ["envio", true], ["fraude", false], ["fraude", false]]);
  assert.ok(itens.every((r) => r.id && r.nome && r.texto && !/fraude|adulterado/i.test(r.texto)));
});
test("antes de marcar a suspeita: o que trava, o que já travava e as reservas; a regra desligada aparece", async () => {
  const c = await cena(), m = await c.nova(48), url = `/pessoas/${c.a.conta.id}/suspeita`;
  let r = await c.ver(url); assert.deepEqual([r.trava, r.jaTravada, r.alertas, r.reservas.futuras.map((x) => x.mission)], [true, false, { abertos: 0, confirmados: 0 }, [m.id]]);
  await c.suspeita(); r = await c.ver(url); assert.deepEqual([r.jaTravada, r.alertas.abertos], [true, 1]); await trocarRegras({ FRAUDE_BLOQUEIA_CONTA: false }); assert.equal((await c.ver(url)).trava, false);
  assert.equal((await c.eq.n.get(`${E}/pessoas/${randomUUID()}/suspeita`)).status, 404);
});
test("alertas: há quantas horas espera, quem abriu, se limpar solta a conta, e a busca pelo nome", async () => {
  const c = await cena(); await c.suspeita(); adiantar(5 * 36e5 + 6e4); let [al] = (await c.ver("/alertas?situacao=aberto")).itens;
  assert.deepEqual([al.esperaHoras, al.outros, al.solta, al.abertoPorEmail], [5, 0, true, c.eq.conta.email]); await c.suspeita();
  const r = await c.ver("/alertas?situacao=aberto"); assert.deepEqual(r.itens.map((x) => [x.outros, x.solta]), [[1, false], [1, false]]); assert.ok(r.itens[0].abertoEm <= r.itens[1].abertoEm);
  assert.equal((await c.ver(`/alertas?busca=${encodeURIComponent(al.nome.split(" ")[0].toUpperCase())}`)).total, 2); assert.equal((await c.ver("/alertas?busca=ninguem")).total, 0); assert.equal((await c.ver("/alertas?limite=1")).proximo, "1");
});
test("falta: a lista acha pelo nome, e a prévia diz o que a loja paga e a suspensão que cai, igual ao que acontece", async () => {
  const c = await cena(), p = await c.falta(), l = await c.ver("/missoes/faltas?busca=centro"); assert.deepEqual([l.total, l.itens[0].id, l.itens[0].mission.id], [1, p.id, p.missaoId]); assert.equal((await c.ver("/missoes/faltas?busca=ninguem")).total, 0);
  const v = await c.ver(`/missoes/faltas/${p.id}`); assert.equal(v.cobra, 88); assert.equal(Math.round((v.saldo - v.saldoDepois) * 100), 8800); assert.ok(v.suspensao.ate); assert.equal(v.outraSuspensao, null); assert.equal(v.volta, "confirmada"); assert.ok(v.lojaAte);
  ok(await c.eq.n.post(`${E}/missoes/faltas/${p.id}/desfazer`, { motivo: MOTIVO })); assert.equal((await c.ver(`/dinheiro/empresas/${c.empresa.id}/movimentos`)).unidades[0].value, v.saldoDepois);
  assert.equal((await c.eq.n.get(`${E}/missoes/faltas/${p.id}`)).status, 422); assert.equal((await c.ver("/missoes/faltas")).total, 0);
});
test("ficha da pessoa: chave escondida, suspensão, faltas e verificação; a da empresa: saldo por unidade e origem do bloqueio", async () => {
  const c = await cena(); await c.falta(); await c.suspeita(); const f = await c.ver(`/contas/autonomo/${c.a.conta.id}`);
  assert.deepEqual([f.faltas, f.emVerificacao, f.alertasAbertos, f.podeTrocarChave, !!f.suspensao.ate], [1, true, 1, false, true]); assert.ok(!f.pix || f.pix.pix.includes("•"));
  ok(await c.eq.n.post(`${E}/dinheiro/empresas/${c.empresa.id}/bloqueio`, { bloquear: true, motivo: "A loja não respondeu à equipe" })); const e = await c.ver(`/contas/empresa/${c.empresa.id}`);
  assert.deepEqual([e.situacao, e.origem, e.unidades.length], ["bloqueada", "equipe", 1]); assert.match(e.avisoDoBloqueio, /não respondeu/);
  assert.equal((await c.ver("/contas?area=empresa&origem=equipe")).total, 1); assert.equal((await c.ver("/contas?area=empresa&origem=divida")).total, 0); assert.equal(await M.Auditoria.count({ where: { acao: "conta.abrir" } }), 2);
  for (const area of ["autonomo", "empresa"]) assert.equal((await c.eq.n.get(`${E}/contas/${area}/${randomUUID()}`)).status, 404);
});
test("livro do saldo: cada entrada diz quanto ainda dá para corrigir", async () => {
  const c = await cena(), url = `/dinheiro/empresas/${c.empresa.id}/movimentos`, [m] = (await c.ver(url)).itens; assert.equal(m.corrigivel, 200);
  ok(await c.eq.n.post(`${E}/dinheiro/movimentos/${m.id}/corrigir`, { valor: 50, motivo: "Entrou com o valor errado" }, { "idempotency-key": randomUUID() }), 201);
  const r = await c.ver(url); assert.deepEqual([r.itens.find((x) => x.id === m.id).corrigivel, r.itens.find((x) => x.kind === "ajuste").corrigivel, r.unidades[0].value], [150, undefined, 150]); assert.equal((await c.ver(`${url}?tipo=ajuste`)).total, 1);
});
test("registro: só o que a equipe fez, com nome, grupo, dia e busca, da mais nova à mais velha", async () => {
  const c = await cena(), p = await c.falta(); ok(await c.eq.n.post(`${E}/missoes/faltas/${p.id}/desfazer`, { motivo: MOTIVO })); await c.suspeita();
  await M.Auditoria.create({ contaId: c.conta.id, acao: "horas.confirmar", alvo: p.id });
  const r = await c.ver("/auditoria"); assert.ok(r.itens.every((x) => x.quem.id === c.eq.conta.id)); assert.ok(r.itens.length < await M.Auditoria.count(), "o que a loja fez não entra"); assert.deepEqual(r.itens.map((x) => Number(x.id)), r.itens.map((x) => Number(x.id)).sort((x, y) => y - x));
  const nome = (await M.Autonomo.findByPk(c.a.conta.id)).nome, s = await c.ver("/auditoria?grupo=suspeitas"); assert.deepEqual(s.itens.map((x) => [x.acao, x.nome]), [["alerta.fraude", nome]]);
  assert.deepEqual((await c.ver("/auditoria?grupo=missoes")).itens.map((x) => [x.acao, x.nome]), [["falta.desfazer.equipe", nome]]); assert.ok((await c.ver(`/auditoria?alvo=${c.a.conta.id}`)).total >= 2); assert.equal((await c.ver("/auditoria?ate=2020-01-01")).total, 0);
  const pix = await M.Repasse.create({ contaId: c.a.conta.id, tipo: "semanal", dia: "2026-12-25", semana: "2026-12-25", centavos: 100, taxaCentavos: 0, situacao: "enviando", chaveMascarada: "a•••", idExterno: randomUUID() }); ok(await c.eq.n.post(`${E}/dinheiro/repasses/${pix.id}/feito`));
  assert.deepEqual((await c.ver("/auditoria?grupo=dinheiro")).itens.map((x) => [x.acao, x.nome]), [["pix.feito", nome]]);
  assert.equal((await c.ver(`/auditoria?busca=${encodeURIComponent("pessoa errada")}`)).total, 1); assert.equal((await c.eq.n.get(`${E}/auditoria?grupo=outro`)).status, 400);
});
test("filas de dinheiro trazem o valor, e a antecipação diz se passou do prazo; turmas por marcar e busca nos pedidos", async () => {
  const c = await cena(), pix = (tipo, centavos, mais) => M.Repasse.create({ contaId: c.a.conta.id, tipo, dia: "2026-12-25", centavos, taxaCentavos: 0, situacao: "enviando", chaveMascarada: "a•••", idExterno: randomUUID(), ...mais });
  await pix("semanal", 8000, { semana: "2026-12-25" }); await pix("antecipado", 5050, { previstoEm: new Date(Date.now() - 36e5) }); let { filas } = await c.ver("/filas");
  assert.deepEqual([filas.pixDaSemana.total, filas.antecipacoes.total, filas.antecipacoes.atrasado, filas.recargas.total, "total" in filas.cadastros], [80, 50.5, true, 0, false]);
  const t = await novaTurma(c.eq); ok(await c.a.n.post(LUGAR(t.id))); assert.equal((await c.ver("/turmas?situacao=marcar")).total, 0); adiantar(10 * 864e5); assert.deepEqual((await c.ver("/turmas?situacao=marcar")).itens.map((x) => [x.id, x.porMarcar, "people" in x]), [[t.id, 1, false]]);
  await M.Pedido.create({ contaId: c.a.conta.id, grupo: "suporte", tipo: "suporte", assunto: "Pagamento", texto: "O Pix não caiu", situacao: "enviado" });
  assert.equal((await c.ver("/pedidos?busca=PAGAMÉNTO")).total, 1); assert.equal((await c.ver("/pedidos?busca=camiseta")).total, 0);
});
