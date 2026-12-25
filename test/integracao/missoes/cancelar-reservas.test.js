/** A equipe cancela reservas futuras: sem penalidade, com o dinheiro certo nos dois finais, e sem contar o motivo a ninguém. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { cancelarReservas, reservasFuturas } from "../../../src/features/missoes/cancelar-reservas.service.js";
import { lancar, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { devolverSobras } from "../../../src/features/tarefas/fim-da-missao.service.js";
import { derrubarReservas } from "../../../src/features/tarefas/reservas-suspensas.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const H = 36e5, MOTIVO = "segredo-da-equipe suspeita de fraude", PROIBIDO = /segredo-da-equipe|fraude|suspeit|equipe|verifica/i;
async function cena() {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades, a = await novoAutonomo(), { conta: equipe } = await novaEquipe();
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 100_000, texto: "Pix", chave: randomUUID() }, t));
  const nova = (emHoras, situacao = "confirmada", mais = {}) => novaMissao({ empresa: e.empresa, unidade: u, emHoras, vagas: 1, pagaAntes: true, taxaPct: 10, pessoas: situacao ? [[a.conta, situacao]] : [], ...mais });
  const parte = (m, conta = a.conta) => M.Participacao.findOne({ where: { missaoId: m.id, contaId: conta.id } });
  return { ...e, u, a, equipe, nova, parte, cancelar: (reservas) => cancelarReservas(equipe, a.conta.id, { reservas, motivo: MOTIVO }) };
}

test("lista só o que ainda dá para cancelar, da mais próxima à mais distante", async () => {
  const c = await cena(), longe = await c.nova(60), perto = await c.nova(24, "reservada"); await c.nova(-1); await c.nova(40, "saiu"); await c.nova(80, "confirmada", { canceladaEm: agora() });
  assert.deepEqual((await reservasFuturas(c.a.conta.id)).map((r) => r.mission), [perto.id, longe.id]);
});
test("cancela sem penalidade nenhuma, e o lugar volta para a lista", async () => {
  const c = await cena(), m = await c.nova(24), p = await c.parte(m), b = await novoAutonomo();
  const antes = (await c.a.n.get("/v1/autonomo/reputacao")).corpo;
  assert.deepEqual(await c.cancelar([p.id, p.id]), { canceladas: [p.id], naoDeu: [] });
  assert.deepEqual((await c.a.n.get("/v1/autonomo/reputacao")).corpo, antes); assert.equal(await M.Suspensao.count(), 0);
  await p.reload(); assert.deepEqual([p.situacao, p.antes, p.faltaEm], ["perdeu", "equipe", null]);
  assert.equal(await saldoDe(c.u.id), 100_000, "o valor segue reservado");
  const r = await c.a.n.post(`/v1/missoes/${m.id}/presenca`); assert.deepEqual([r.status, r.corpo.error], [422, "reserva-cancelada"]); assert.doesNotMatch(r.texto ?? JSON.stringify(r.corpo), PROIBIDO);
  assert.deepEqual((await c.a.n.get(`/v1/autonomo/missoes/${m.id}`)).corpo.lost, [], "não é lugar perdido por não confirmar");
  assert((await b.n.get("/v1/autonomo/missoes")).corpo.itens.some((x) => x.id === m.id)); assert.equal((await b.n.post(`/v1/missoes/${m.id}/reserva`)).status, 201);
});
test("alguém assume: a loja paga um lugar só", async () => {
  const c = await cena(), m = await c.nova(24), b = await novoAutonomo(); await c.cancelar([(await c.parte(m)).id]);
  assert.equal((await b.n.post(`/v1/missoes/${m.id}/reserva`)).status, 201);
  await (await c.parte(m, b.conta)).update({ situacao: "finalizada", entradaEm: m.inicioEm, saidaEm: m.fimEm });
  adiantar(m.fimEm - agora() + H); await devolverSobras(); await devolverSobras();
  assert.equal(await saldoDe(c.u.id), 100_000); assert.equal(await M.Movimento.count({ where: { missaoId: m.id } }), 0);
});
test("ninguém assume: volta inteiro, com a taxa, uma vez", async () => {
  const c = await cena(), m = await c.nova(24); await c.cancelar([(await c.parte(m)).id]);
  adiantar(m.fimEm - agora() + H); await Promise.all([devolverSobras(), devolverSobras()]); await devolverSobras();
  assert.equal(await saldoDe(c.u.id), 108_800); assert.equal(await M.Movimento.count({ where: { missaoId: m.id } }), 1);
});
test("o que não deu vem por item, e não derruba os outros", async () => {
  const c = await cena(), outra = await novoAutonomo(), boa = await c.parte(await c.nova(24)), comecou = await c.parte(await c.nova(-0.1)), entrou = await c.parte(await c.nova(0.2, "presente"));
  const parada = await c.parte(await c.nova(48, "confirmada", { canceladaEm: agora() })), saiu = await c.parte(await c.nova(60, "saiu"));
  const alheia = await c.parte(await c.nova(72, null, { pessoas: [[outra.conta, "reservada"]] }), outra.conta), nada = randomUUID();
  const r = await c.cancelar([comecou.id, entrou.id, parada.id, saiu.id, alheia.id, nada, boa.id]);
  assert.deepEqual(r.canceladas, [boa.id]); assert(r.naoDeu.every((x) => x.texto));
  assert.deepEqual(r.naoDeu.map((x) => x.motivo), ["ja-comecou", "ja-entrou", "missao-cancelada", "ja-saiu", "nao-encontrada", "nao-encontrada"]);
  assert.equal((await alheia.reload()).situacao, "reservada"); assert.deepEqual((await c.cancelar([boa.id])).naoDeu.map((x) => x.motivo), ["ja-cancelada"]);
});
test("desfazer uma falta não conta esta reserva entre as que caíram", async () => {
  const c = await cena(), foi = await c.nova(-1), url = `/v1/empresa/missoes/${foi.id}/pessoas/${c.a.conta.id}/falta`, p = await c.parte(await c.nova(24));
  await c.cancelar([p.id]); assert.equal((await c.n.post(url)).status, 200); await derrubarReservas(); assert.equal((await c.n.delete(url)).status, 200);
  assert.equal((await p.reload()).antes, "equipe"); assert.doesNotMatch((await M.Evento.findOne({ where: { contaId: c.a.conta.id, titulo: "A loja desfez a falta" } })).texto, /caiu com a falta/);
});
test("a pessoa e a loja nunca recebem o motivo; a auditoria tem tudo", async () => {
  const c = await cena(), m = await c.nova(24), p = await c.parte(m); await c.cancelar([p.id]);
  const avisos = await M.Evento.findAll({ where: { missaoId: m.id } }); assert.equal(avisos.length, 2);
  for (const e of avisos) assert.doesNotMatch(JSON.stringify([e.titulo, e.texto, e.tipo, e.chave]), PROIBIDO);
  const [loja, pessoa] = [avisos.find((e) => e.empresaId), avisos.find((e) => e.contaId)];
  assert.deepEqual([loja.titulo, pessoa.titulo], ["Um lugar ficou livre", "Sua reserva foi cancelada"]); assert(!loja.texto.includes(c.a.autonomo.nome)); assert.match(pessoa.texto, /não conta como falta.*suporte/);
  for (const url of ["/v1/empresa/base", `/v1/empresa/missoes/${m.id}`, "/v1/empresa/missoes", "/v1/empresa/avisos"]) { const r = await c.n.get(url); assert.doesNotMatch(JSON.stringify(r.corpo), /segredo-da-equipe|fraude|suspeit|reserva\.cancelad/i, url); }
  const detalhe = (await c.n.get(`/v1/empresa/missoes/${m.id}`)).corpo; assert.deepEqual([detalhe.people, detalhe.lost], [[], []]);
  const [a] = await M.Auditoria.findAll({ where: { acao: "reserva.cancelar" } }); assert.deepEqual([a.contaId, a.alvo, a.detalhe], [c.equipe.id, c.a.conta.id, { reserva: p.id, missao: m.id, motivo: MOTIVO }]);
});
