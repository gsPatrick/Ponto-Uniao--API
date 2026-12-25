/** A equipe cancela enquanto outros mexem na mesma reserva. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { cancelarReservas } from "../../src/features/missoes/cancelar-reservas.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
async function cena() {
  const e = await novaEmpresa(), a = await novoAutonomo(), { conta: equipe } = await novaEquipe(), ms = [];
  for (const h of [24, 48, 72]) ms.push(await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: h, vagas: 1, pessoas: [[a.conta, "confirmada"]] }));
  const partes = () => M.Participacao.findAll({ where: { contaId: a.conta.id } }), ids = (await partes()).map((p) => p.id);
  return { ...e, a, equipe, ms, partes, ids, cancelar: (reservas = ids) => cancelarReservas(equipe, a.conta.id, { reservas, motivo: "conferência" }) };
}
const avisos = (titulo) => M.Evento.count({ where: { titulo } });

test("toque duplo e dois administradores, em ordens trocadas: cada reserva cai e avisa uma vez", async () => {
  const c = await cena(), rs = await Promise.all([c.cancelar(), c.cancelar([...c.ids].reverse()), c.cancelar()]);
  assert.deepEqual(rs.flatMap((r) => r.canceladas).sort(), [...c.ids].sort()); assert(rs.flatMap((r) => r.naoDeu).every((x) => x.motivo === "ja-cancelada"));
  assert.equal(await avisos("Sua reserva foi cancelada"), 3); assert.equal(await avisos("Um lugar ficou livre"), 3); assert.equal(await M.Auditoria.count({ where: { acao: "reserva.cancelar" } }), 3);
});
test("a pessoa cancela no mesmo instante: vale um dos dois, e nunca os dois", async () => {
  const c = await cena(), [r, ...dela] = await Promise.all([c.cancelar(), ...c.ms.map((m) => c.a.n.delete(`/v1/missoes/${m.id}/reserva`))]);
  const partes = await c.partes(); assert.equal(partes.length, 3); assert(dela.every((x) => x.status < 500), JSON.stringify(dela.map((x) => x.corpo)));
  for (const p of partes) { const pelaEquipe = r.canceladas.includes(p.id); assert.equal(p.situacao, pelaEquipe ? "perdeu" : "saiu"); if (!pelaEquipe) assert.equal(r.naoDeu.find((x) => x.id === p.id).motivo, "ja-saiu"); }
  assert.equal(await avisos("Sua reserva foi cancelada"), r.canceladas.length);
});
