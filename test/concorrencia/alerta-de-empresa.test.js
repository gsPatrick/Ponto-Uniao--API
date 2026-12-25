/** A equipe marca a suspeita enquanto a empresa publica ou aumenta lugares: ou saiu antes do alerta, ou não sai. Nunca depois dele. Dinheiro entrando junto não derruba nada. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { Op } from "sequelize";
import { abrirAlerta, travarPessoa } from "../../src/features/alertas/alertas.service.js";
import { confirmarRecarga } from "../../src/features/saldo/recarga-conferir.service.js";
import { adicionarSaldo, corrigirSaldo } from "../../src/features/saldo/saldo-equipe.service.js";
import { lancar } from "../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const pedido = (u, start) => ({ roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start, hours: 1, seats: 2 });
const cena = async () => { const e = await novaEmpresa({ unidades: ["Centro", "Norte"] }), eq = await novaEquipe(); for (const u of e.unidades) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e8, texto: "Pix", chave: `s:${u.id}` }, t)); return { ...e, eq }; };
/** Marca dentro de uma transação, e segura antes de gravar. */
const marcar = (c, segurar = 0) => M.sequelize.transaction(async (t) => {
  const empresaId = await travarPessoa(c.conta.id, t);
  await abrirAlerta(c.eq.conta, { contaId: c.conta.id, empresaId, origem: "documento", alvo: randomUUID(), doc: "contrato-social", recusa: "suspeita", nota: "O carimbo foi colado por cima." }, "", t);
  await pausa(segurar);
});
test("publicar durante a marcação espera e é recusado, nas duas unidades", async () => {
  const c = await cena(), m = await novaMissao({ empresa: c.empresa, unidade: c.unidades[0] }), marcando = marcar(c, 250); await pausa(100);
  const rs = await Promise.all([...c.unidades.map((u) => c.n.post(BASE, pedido(u, 8))), c.n.patch(`${BASE}/${m.id}`, { seats: 5 })]); await marcando;
  assert.deepEqual(rs.map((r) => r.corpo.error), Array(3).fill("conta-em-verificacao")); assert.equal(await M.Missao.count(), 1); await m.reload(); assert.equal(m.vagas, 2);
});
test("marcar no meio de várias publicações: sem trava cruzada, e nada sai depois do alerta", async () => {
  for (let volta = 0; volta < 6; volta++) {
    await limpar(); const c = await cena(), m = await novaMissao({ empresa: c.empresa, unidade: c.unidades[1] });
    const publicar = Array.from({ length: 8 }, (_, i) => c.n.post(BASE, pedido(c.unidades[i % 2], i + 6))), mais = c.n.patch(`${BASE}/${m.id}`, { seats: 6 });
    const [rs, r] = [await Promise.all([...publicar, marcar(c)]), await mais];
    for (const x of [...rs.slice(0, 8), r]) assert.ok(x.status < 300 || x.corpo.error === "conta-em-verificacao", JSON.stringify(x.corpo));
    assert.equal(await M.Missao.count(), 1 + rs.slice(0, 8).filter((x) => x.status === 201).length);
    assert.equal((await c.n.post(BASE, pedido(c.unidades[0], 20))).corpo.error, "conta-em-verificacao");
  }
});
test("marcar, publicar, aumentar lugares, recarregar e corrigir saldo, tudo junto: ninguém cai, e o livro fecha", async () => {
  for (let volta = 0; volta < 5; volta++) {
    await limpar(); const c = await cena(), [u, v] = c.unidades, m = await novaMissao({ empresa: c.empresa, unidade: u });
    const errado = await adicionarSaldo(c.eq.conta, { unidadeId: u.id, valor: 100, motivo: "Acerto" }, `a:${volta}`), { id: recarga } = (await c.n.post("/v1/empresa/saldo/recargas", { unit: v.id, value: 200 })).corpo;
    const [rs, ...resto] = await Promise.allSettled([
      Promise.all([...Array.from({ length: 6 }, (_, i) => c.n.post(BASE, pedido(c.unidades[i % 2], i + 6))), c.n.patch(`${BASE}/${m.id}`, { seats: 5 }), c.n.post("/v1/empresa/saldo/recargas", { unit: u.id, value: 300 })]),
      confirmarRecarga(c.eq.conta, recarga), corrigirSaldo(c.eq.conta, errado.id, { motivo: "Engano" }, `c:${volta}`), adicionarSaldo(c.eq.conta, { unidadeId: v.id, valor: 50, motivo: "Acerto" }, `b:${volta}`), marcar(c),
    ]);
    assert.deepEqual(resto.map((r) => r.reason?.message ?? "deu certo"), Array(4).fill("deu certo"));
    for (const r of rs.value) assert.ok(r.status < 300 || r.corpo.error === "conta-em-verificacao", JSON.stringify(r.corpo));
    const missoes = rs.value.slice(0, 6).filter((r) => r.status === 201).length;
    assert.equal(await M.Missao.count(), 1 + missoes); assert.equal(await M.Movimento.count({ where: { chave: { [Op.like]: "publicar:%" } } }), missoes, "cada missão no ar foi cobrada uma vez");
    assert.equal((await c.n.post(BASE, pedido(v, 20))).corpo.error, "conta-em-verificacao");
  }
});
