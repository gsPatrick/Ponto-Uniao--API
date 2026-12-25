/** Dois pedidos no mesmo saldo, ao mesmo tempo, com o banco de verdade. No fim, a soma do livro é o que manda. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { confirmarRecarga, recusarRecarga } from "../../src/features/saldo/recarga-conferir.service.js";
import { cancelarRecarga } from "../../src/features/saldo/recarga-empresa.service.js";
import { adicionarSaldo, corrigirSaldo } from "../../src/features/saldo/saldo-equipe.service.js";
import { saldoDe } from "../../src/features/saldo/saldo-lancar.service.js";
import { zerarSimulado } from "../../src/providers/pagamentos/index.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const R = "/v1/empresa/saldo/recargas";
const ok = (l) => l.filter((r) => r.status === "fulfilled").length;

test("vinte confirmações juntas da mesma recarga põem o saldo uma vez", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], [a, b] = [await novaEquipe(), await novaEquipe()], { id } = (await loja.n.post(R, { unit: u.id, value: 200 })).corpo;
  const l = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => confirmarRecarga((i % 2 ? a : b).conta, id))); assert.equal(ok(l), 20);
  assert.equal(await saldoDe(u.id), 20000); assert.equal(await M.Movimento.count(), 1); assert.equal(await M.Evento.count({ where: { chave: `recarga-paga:${id}` } }), 1);
});
test("confirmar, recusar e cancelar juntos: vale um só, e o saldo concorda com a situação", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], eq = await novaEquipe();
  for (let i = 0; i < 6; i++) {
    const antes = await saldoDe(u.id), { id } = (await loja.n.post(R, { unit: u.id, value: 100 + i })).corpo;
    await Promise.allSettled([recusarRecarga(eq.conta, id, { motivo: "Não chegou" }), cancelarRecarga({ ...loja.gestor.get(), empresaId: loja.empresa.id }, id), confirmarRecarga(eq.conta, id)]);
    const c = await M.Cobranca.findByPk(id); assert.equal(await saldoDe(u.id) - antes, c.situacao === "paga" ? (100 + i) * 100 : 0, c.situacao);
  }
});
test("corrigir o saldo enquanto a empresa publica: nunca fica missão sem fundo sem a equipe saber", async () => {
  const eq = await novaEquipe(), dia = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  for (let i = 0; i < 5; i++) {
    const loja = await novaEmpresa(), u = loja.unidades[0], m = await adicionarSaldo(eq.conta, { unidadeId: u.id, valor: 100, motivo: "x" }, `a${i}`);
    const publicar = () => loja.n.post("/v1/empresa/missoes", { unit: u.id, roleId: "caixa", days: [dia], start: 9, hours: 4, seats: 1, bonus: 0, notes: "", needs: null, perks: [] });
    const [p, c] = await Promise.allSettled([publicar(), corrigirSaldo(eq.conta, m.id, { motivo: "Engano" }, `c${i}`)]);
    const publicou = p.value.status === 201, corrigiu = c.status === "fulfilled"; assert.equal(Number(publicou) + Number(corrigiu), 1, `publicou ${p.value.status}, corrigiu ${c.status}`);
    assert.equal(publicou ? c.reason.code : p.value.corpo.error, publicou ? "sem-fundo" : "saldo-insuficiente", JSON.stringify(p.value.corpo)); assert.ok(await saldoDe(u.id) >= 0);
  }
});
test("cinco correções juntas da mesma entrada nunca tiram mais do que ela trouxe", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], eq = await novaEquipe(), m = await adicionarSaldo(eq.conta, { unidadeId: u.id, valor: 100, motivo: "x" }, "a"); await adicionarSaldo(eq.conta, { unidadeId: u.id, valor: 500, motivo: "y" }, "b");
  const l = await Promise.allSettled(Array.from({ length: 5 }, (_, i) => corrigirSaldo(eq.conta, m.id, { valor: 40, motivo: "x" }, `c${i}`))); assert.equal(ok(l), 2); assert.equal(await saldoDe(u.id), 60000 - 8000);
});
