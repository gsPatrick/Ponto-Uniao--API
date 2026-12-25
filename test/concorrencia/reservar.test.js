/** Disputa por lugar e pelo limite de missões seguidas: pedidos no mesmo instante, com banco de verdade. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { abrirAlerta, travarPessoa } from "../../src/features/alertas/alertas.service.js";
import { cancelarReservas } from "../../src/features/missoes/cancelar-reservas.service.js";
import { derrubarReservas } from "../../src/features/tarefas/reservas-suspensas.service.js";
import { tirarSemConfirmacao } from "../../src/features/tarefas/sem-confirmacao.service.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm, instante } from "../../src/utils/tempo.js";
import { descer, limpar, modelos, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

const { Evento, Participacao, Suspensao } = modelos;
const M = "/v1/missoes", DENTRO = ["reservada", "confirmada"];
before(subir); after(descer);
beforeEach(async () => { await limpar(); adiantar(instante(diaEm(agora()), 720) - agora()); });
const cena = async (extra) => { const e = await novaEmpresa(extra); return { ...e, unidade: e.unidades[0] }; };
const em = (c, dias, extra = {}) => novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: dias * 24 + 2, ...extra });
const reservar = (a, m) => a.n.post(`${M}/${m.id}/reserva`);
const pessoas = (n) => Promise.all(Array.from({ length: n }, () => novoAutonomo()));
const deram = (rs) => rs.filter((r) => r.status === 201).length;
const erros = (rs) => rs.filter((r) => r.status !== 201).map((r) => r.corpo.error);

test("vinte pessoas querem o último lugar: uma fica, as outras sabem que lotou", async () => {
  const c = await cena(), gente = await pessoas(21), m = await em(c, 1, { vagas: 2, pessoas: [[gente[0].conta, "confirmada"]] });
  const rs = await Promise.all(gente.slice(1).map((a) => reservar(a, m)));
  assert.equal(deram(rs), 1); assert(rs.every((r) => r.status === 201 || r.status === 409), JSON.stringify(rs.map((r) => r.status)));
  assert.equal(await Participacao.count({ where: { missaoId: m.id, situacao: DENTRO } }), 2);
});
test("a mesma pessoa toca dez vezes em reservar: um lugar só", async () => {
  const c = await cena(), a = await novoAutonomo(), m = await em(c, 1, { vagas: 5 });
  await Promise.all(Array.from({ length: 10 }, () => reservar(a, m)));
  assert.equal(await Participacao.count({ where: { missaoId: m.id, situacao: DENTRO } }), 1);
});
test("cinco dias seguidos na mesma loja, tocados juntos: nunca passa de três emendados", async () => {
  const c = await cena(), a = await novoAutonomo(), ms = []; for (const n of [1, 2, 3, 4, 5]) ms.push(await em(c, n));
  const rs = await Promise.all(ms.map((m) => reservar(a, m)));
  assert(erros(rs).length && erros(rs).every((e) => e === "seguidas"), JSON.stringify(erros(rs)));
  let emenda = 0, maior = 0; for (const r of rs) { emenda = r.status === 201 ? emenda + 1 : 0; maior = Math.max(maior, emenda); }
  assert(maior <= 3, `${maior} seguidas`); assert(deram(rs) >= 3);
});
test("o limite por empresa vale entre duas unidades reservadas no mesmo instante", async () => {
  const c = await cena({ unidades: ["Centro", "Sul"] }), a = await novoAutonomo(); await trocarRegras({ SEGUIDAS_ESCOPO: "empresa" });
  const ms = []; for (const n of [1, 2, 3, 4]) ms.push(await em({ ...c, unidade: c.unidades[n % 2] }, n));
  const rs = await Promise.all(ms.map((m) => reservar(a, m))); assert.equal(deram(rs), 3); assert.deepEqual(erros(rs), ["seguidas"]);
});
test("o limite muda enquanto a pessoa reserva: cada reserva diz a versão que seguiu, e nenhuma cai", async () => {
  const c = await cena(), gente = await pessoas(6), ms = []; for (const n of [1, 2]) ms.push(await em(c, n, { vagas: 6 }));
  const [v2, ...rs] = await Promise.all([trocarRegras({ SEGUIDAS_MAX: 1 }), ...gente.map(async (a) => [await reservar(a, ms[0]), await reservar(a, ms[1])])]);
  for (const [i, [um, dois]] of rs.entries()) {
    assert.equal(um.status, 201); const ps = await Participacao.findAll({ where: { contaId: gente[i].conta.id, situacao: DENTRO } });
    if (dois.status === 201) assert.equal(ps.find((p) => p.missaoId === ms[1].id).regraVersao, 1, "duas seguidas só pela regra antiga");
    else assert.deepEqual([dois.corpo.error, dois.corpo.max], ["seguidas", 1]);
    assert(ps.every((p) => [1, v2].includes(p.regraVersao))); assert.equal(ps.length, dois.status === 201 ? 2 : 1);
  }
});
test("confirmar no mesmo instante em que o prazo fecha: ou confirmou, ou perdeu e foi suspensa", async () => {
  const c = await cena(), gente = await pessoas(8), m = await novaMissao({ empresa: c.empresa, unidade: c.unidade, emHoras: 1.99, vagas: 8, pessoas: gente.map((a) => [a.conta, "reservada"]) });
  const antes = new Date(+m.inicioEm - 3 * 36e5).toISOString(); // tocou sem internet, ainda no prazo
  await Promise.all([tirarSemConfirmacao(), tirarSemConfirmacao(), ...gente.map((a) => a.n.post(`${M}/${m.id}/presenca`, undefined, { "x-feito-em": antes }))]);
  await tirarSemConfirmacao();
  for (const p of await Participacao.findAll({ where: { missaoId: m.id } })) assert.equal(await Suspensao.count({ where: { contaId: p.contaId } }), p.situacao === "perdeu" ? 1 : 0, p.situacao);
});
test("a tarefa das reservas suspensas em duas cópias da API: cada reserva cai e avisa uma vez", async () => {
  const c = await cena(), a = await novoAutonomo(), foi = await novaMissao({ ...c, emHoras: -1, pessoas: [[a.conta, "confirmada"]] }), futura = await em(c, 2, { pessoas: [[a.conta, "reservada"]] });
  assert.equal((await c.n.post(`/v1/empresa/missoes/${foi.id}/pessoas/${a.conta.id}/falta`)).status, 200);
  await Promise.all([derrubarReservas(), derrubarReservas()]);
  assert.equal((await Participacao.findOne({ where: { missaoId: futura.id } })).situacao, "perdeu"); assert.equal(await Evento.count({ where: { contaId: a.conta.id, titulo: "Sua reserva caiu" } }), 1);
});
/** Marca como a tela da equipe marca: a pessoa travada primeiro. Devolve a hora em que a marca passou a valer. */
const marcar = async (equipe, a) => { await modelos.sequelize.transaction(async (t) => { await travarPessoa(a.conta.id, t); await abrirAlerta(equipe, { contaId: a.conta.id, origem: "documento", alvo: a.conta.id, doc: "identidade", recusa: "suspeita", nota: "Conferir com a pessoa por telefone" }, "", t); }); };
test("a equipe põe a conta em verificação enquanto a pessoa reserva: depois da marca, nada entra", async () => {
  const c = await cena(), a = await novoAutonomo(), { conta: equipe } = await novaEquipe(), ms = []; for (const n of [1, 2, 3, 4]) ms.push(await em(c, n, { funcao: "caixa", unidade: (await novaEmpresa()).unidades[0] }));
  let marcada = false;
  const pedidos = Array.from({ length: 12 }, async (_, i) => { await new Promise((r) => setTimeout(r, i * 15)); const depois = marcada; return { depois, r: await reservar(a, ms[i % 4]) }; });
  const marca = new Promise((r) => setTimeout(r, 60)).then(() => marcar(equipe, a)).then(() => { marcada = true; });
  const rs = await Promise.all(pedidos); await marca;
  for (const { depois, r } of rs) if (depois) assert.notEqual(r.status, 201, "reservou depois da marca");
  const antes = await Participacao.count({ where: { contaId: a.conta.id, situacao: DENTRO } }); assert.equal(antes, deram(rs.map((x) => x.r)));
  const livre = await em(c, 1, { unidade: (await novaEmpresa()).unidades[0] }), r = await reservar(a, livre); assert.deepEqual([r.status, r.corpo.error], [422, "conta-em-verificacao"]);
  const alerta = await modelos.Alerta.findOne({ where: { contaId: a.conta.id } }), primeira = await modelos.Historico.findAll({ where: { acao: "reservou" } }); assert(primeira.length === antes && alerta.trava);
});
test("a pessoa em verificação não pega de volta o lugar que a equipe cancelou", async () => {
  const c = await cena(), a = await novoAutonomo(), { conta: equipe } = await novaEquipe(), m = await em(c, 1, { vagas: 1, pessoas: [[a.conta, "confirmada"]] }), [p] = await Participacao.findAll();
  await modelos.ListaPessoa.create({ contaId: a.conta.id, missaoId: m.id, tipo: "avise" }); await marcar(equipe, a);
  const rs = await Promise.all([cancelarReservas(equipe, a.conta.id, { reservas: [p.id], motivo: "conferência" }), ...Array.from({ length: 5 }, () => reservar(a, m))]);
  assert.deepEqual(rs[0].canceladas, [p.id]); assert.equal(await Participacao.count({ where: { missaoId: m.id, situacao: DENTRO } }), 0); assert.equal(await Evento.count({ where: { titulo: "Abriu um lugar" } }), 0);
  assert(rs.slice(1).every((r) => ["conta-em-verificacao", "ja-reservada"].includes(r.corpo.error)));
});
