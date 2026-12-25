/**
 * 25/12/2026. Quem publica e quem para a empresa (bloquear, desativar, encerrar, dívida) usam a mesma ordem de travas: empresa, depois unidade.
 * Ou a missão sai antes, e quem para já a enxerga, ou é recusada. Nunca sai depois. A ordem está em documentacao/Travas.md.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { mudarConta } from "../../src/features/equipe-apoio/equipe-contas.service.js";
import { bloqueio } from "../../src/features/equipe-dinheiro/equipe-pagamentos.service.js";
import { pedirComoEquipe } from "../../src/features/empresa-encerrar/encerrar.service.js";
import { bloquearAtrasadas } from "../../src/features/faturas/bloqueio.service.js";
import { lancar } from "../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const { sequelize } = M, POR = "Endereço em análise";
/** Espera `quantos` pararem na fila do banco, em vez de esperar um tempo. */
async function naFila(quantos) {
  for (const fim = Date.now() + 10_000; Date.now() < fim;) {
    const [[{ n }]] = await sequelize.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
    if (n >= quantos) return;
    await new Promise((r) => { setTimeout(r, 10); });
  }
  throw new Error(`não chegaram ${quantos} à fila`);
}
const cena = async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe(), [u] = loja.unidades, id = loja.empresa.id;
  await sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e7, texto: "Pix", chave: `inicio:${u.id}` }, t));
  return { loja, eq, u, id, publicar: (start = 8) => loja.n.post("/v1/empresa/missoes", { roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start, hours: 2, seats: 1 }) };
};
const divida = (id) => M.Fatura.create({ empresaId: id, competencia: "2020-01", vencimento: "2020-02-28", fechadaEm: agora(), totalCentavos: 8000, taxaCentavos: 0, situacao: "aberta" });
const PARAR = {
  bloquear: { faz: (c) => bloqueio(c.eq.conta, c.id, { bloquear: true, motivo: POR }), erro: "empresa-bloqueada" },
  desativar: { faz: (c) => mudarConta(c.eq.conta, "empresa", c.id, { situacao: "desativada", motivo: POR }), erro: "conta-desativada" },
  "bloquear por dívida": { antes: (c) => divida(c.id), faz: () => bloquearAtrasadas(), erro: "empresa-bloqueada" },
};
for (const [nome, { antes, faz, erro }] of Object.entries(PARAR)) test(`${nome} espera quem já está publicando, e depois ninguém publica`, async () => {
  const c = await cena(), ordem = []; await antes?.(c); let publicando, parando;
  await sequelize.transaction(async (transaction) => {
    await M.Unidade.findByPk(c.u.id, { lock: true, transaction }); // a publicação para aqui, já com a empresa
    publicando = c.publicar().then((r) => { ordem.push("publicou"); return r; }); await naFila(1);
    parando = faz(c).then(() => ordem.push("parou")); await naFila(2);
  });
  const r = await publicando; await parando; assert.equal(r.status, 201, JSON.stringify(r.corpo)); assert.deepEqual(ordem.toSorted(), ["parou", "publicou"]);
  assert.notEqual((await c.loja.empresa.reload()).situacao, "ativa"); assert.equal((await c.publicar(12)).corpo.error, erro); assert.equal(await M.Missao.count(), 1);
});
test("quem esperou a empresa ser parada lê a situação nova e é recusado", async () => {
  for (const [campos, erro] of [[{ situacao: "bloqueada", bloqueioOrigem: "equipe", motivo: POR }, "empresa-bloqueada"], [{ situacao: "desativada", motivo: POR }, "conta-desativada"], [{ encerramentoPedidoEm: new Date() }, "empresa-encerrando"]]) {
    const c = await cena(); let publicando;
    await sequelize.transaction(async (transaction) => {
      const e = await M.Empresa.findByPk(c.id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction }); await e.update(campos, { transaction });
      publicando = c.publicar(); await naFila(1);
    });
    const r = await publicando; assert.deepEqual([r.status, r.corpo.error], [403, erro]); assert.equal(await M.Missao.count(), 0); await limpar();
  }
});
test("encerrar espera a publicação que já começou e enxerga a missão dela", async () => {
  const c = await cena(); let publicando, encerrando;
  await sequelize.transaction(async (transaction) => {
    await M.Unidade.findByPk(c.u.id, { lock: true, transaction }); publicando = c.publicar(); await naFila(1);
    encerrando = pedirComoEquipe(c.eq.conta, c.id, { motivo: POR }).then(() => "encerrou", (e) => e.code); await naFila(2);
  });
  assert.equal((await publicando).status, 201); assert.equal(await encerrando, "empresa-com-pendencia"); assert.equal((await c.loja.empresa.reload()).encerramentoPedidoEm, null);
});
test("duas unidades da mesma empresa publicam juntas, sem uma esperar a outra", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila"] }), [a, b] = loja.unidades; let presa;
  for (const u of [a, b]) await sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e7, texto: "Pix", chave: `inicio:${u.id}` }, t));
  const publicar = (u) => loja.n.post("/v1/empresa/missoes", { roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start: 8, hours: 2, seats: 1 });
  await sequelize.transaction(async (transaction) => {
    await M.Unidade.findByPk(a.id, { lock: true, transaction }); presa = publicar(a); await naFila(1);
    assert.equal((await publicar(b)).status, 201, "a outra loja não esperou");
  });
  assert.equal((await presa).status, 201);
});
test("tudo ao mesmo tempo, várias vezes: ninguém cai, e nada sai depois de parar", async () => {
  for (let i = 0; i < 8; i++) {
    const c = await cena(), { antes, faz, erro } = Object.values(PARAR)[i % 3]; await antes?.(c);
    const { id: recarga } = (await c.loja.n.post("/v1/empresa/saldo/recargas", { unit: c.u.id, value: 200 })).corpo;
    const [rs, ...resto] = await Promise.all([Promise.all([6, 8, 10, 12, 14].map(c.publicar)), faz(c), c.loja.n.put(`/v1/empresa/saldo/recargas/${recarga}/informada`), c.eq.n.post(`/v1/equipe/dinheiro/recargas/${recarga}/confirmar`, {})]);
    for (const r of rs) assert.ok(r.status === 201 || r.corpo.error === erro, JSON.stringify(r.corpo)); assert.ok(resto.slice(1).every((r) => r.status < 500), JSON.stringify(resto.slice(1).map((r) => r.corpo)));
    assert.equal(await M.Missao.count({ where: { empresaId: c.id } }), rs.filter((r) => r.status === 201).length); assert.equal((await c.publicar(16)).corpo.error, erro);
  }
});
