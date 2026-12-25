/**
 * 25/12/2026. Com 36 mil missões antigas por devolver, `sobras` tentou todas de uma vez, com quatro conexões, e as outras tarefas usavam o resto:
 * quem estava na API ficou sem conexão e recebeu erro 500. Agora vai um item por vez, em lotes, por pouco tempo.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { confirmarSozinho, devolverSobras } from "../../src/features/tarefas/fim-da-missao.service.js";
import { criarAgendador } from "../../src/queues/agendador.js";
import { TAREFAS } from "../../src/queues/tarefas.js";
import { custoDe } from "../../src/utils/taxa.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

const { Missao, Movimento, Participacao, sequelize } = M, QUANTAS = 120; // mais de um lote
const H = 36e5, um = async (sql) => (await sequelize.query(sql))[0][0];
before(subir); after(descer);
beforeEach(async () => { await limpar(); await sequelize.query("DELETE FROM tarefas"); });

/** Cada volta para depois de um tempo, e um computador ocupado precisa de mais voltas: repete como o agendador faria. */
async function ateAcabar(volta, falta = () => Missao.count({ where: { sobraEm: null } })) {
  for (let antes = Infinity, resta; ; antes = resta) { await volta(); resta = await falta(); if (!resta) return; assert(resta < antes, "a volta não andou"); }
}
/** Missões acabadas, todas no mesmo milissegundo e em microssegundos diferentes: é onde a ordem dos lotes se perderia. */
async function atrasadas(extra) {
  const e = await novaEmpresa(), m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -30, vagas: 2, ...extra });
  const { id: _, ...igual } = m.get({ plain: true });
  await Missao.bulkCreate(Array.from({ length: QUANTAS - 1 }, () => ({ ...igual, id: randomUUID(), lote: randomUUID() })));
  await sequelize.query("UPDATE missoes SET fim_em = x.fim + x.n * interval '1 microsecond' FROM (SELECT id, date_trunc('milliseconds', fim_em) AS fim, row_number() OVER (ORDER BY id) AS n FROM missoes) x WHERE x.id = missoes.id");
  return m;
}
/** O máximo de conexões ocupadas ao mesmo tempo enquanto `fn` roda. */
async function conexoes(fn) {
  const { pool } = sequelize.connectionManager, pegar = pool.acquire.bind(pool); let maximo = 0;
  pool.acquire = async (...a) => { const c = await pegar(...a); maximo = Math.max(maximo, pool.using); return c; };
  try { await fn(); } finally { delete pool.acquire; }
  return maximo;
}
const certo = async (m) => {
  const { n, total } = await um("SELECT count(*)::int AS n, sum(centavos)::int AS total FROM movimentos");
  assert.deepEqual([n, total], [QUANTAS, QUANTAS * 2 * custoDe(m, m.duracaoMin)]);
  assert.equal(await Missao.count({ where: { sobraEm: null } }), 0);
};
test("muitas sobras atrasadas voltam todas, cada uma uma vez, com uma conexão só", async () => {
  const m = await atrasadas({ pagaAntes: true });
  assert.equal(await conexoes(() => ateAcabar(devolverSobras)), 1); await certo(m);
  await devolverSobras(); await certo(m);
});
test("três cópias da API nas mesmas sobras: cada valor volta uma vez só", async () => {
  const m = await atrasadas({ pagaAntes: true });
  await ateAcabar(() => Promise.all([devolverSobras(), devolverSobras(), devolverSobras()])); await certo(m);
});
test("três agendadores ligados: só um cuida das sobras", async () => {
  const m = await atrasadas({ pagaAntes: true }), lista = TAREFAS.filter((t) => t.nome === "sobras"), copias = [1, 2, 3].map(() => criarAgendador(lista));
  const volta = async () => { await sequelize.query("DELETE FROM tarefas"); assert.deepEqual((await Promise.all(copias.map((c) => c.rodar()))).flat(), ["sobras"]); };
  try { await ateAcabar(volta); } finally { for (const c of copias) await c.parar(); }
  await certo(m);
});
test("sobra que não dá para devolver não segura as outras, e volta quando o defeito some", async () => {
  const m = await atrasadas({ pagaAntes: true });
  const [{ id }] = (await sequelize.query("SELECT id FROM missoes ORDER BY fim_em LIMIT 1"))[0];
  await sequelize.query("CREATE FUNCTION recusar_teste() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'defeito'; END $$");
  await sequelize.query(`CREATE TRIGGER recusar_teste BEFORE INSERT ON movimentos FOR EACH ROW WHEN (NEW.missao_id = '${id}') EXECUTE FUNCTION recusar_teste()`);
  const erros = [], volta = () => devolverSobras().catch((e) => erros.push(e.message)), resta = async () => await Missao.count({ where: { sobraEm: null } }) - 1;
  try { await ateAcabar(volta, resta); } finally { await sequelize.query("DROP TRIGGER recusar_teste ON movimentos"); await sequelize.query("DROP FUNCTION recusar_teste"); }
  assert(erros.length); for (const e of erros) assert.match(e, /^1 de \d+ falharam/);
  assert.equal(await Movimento.count(), QUANTAS - 1); await ateAcabar(devolverSobras); await certo(m);
});
test("muitas horas para confirmar sozinhas: todas entram uma vez, com uma conexão só", async () => {
  await atrasadas(); const { conta } = await novoAutonomo(); await sequelize.query("UPDATE empresas SET auto_horas = '24'");
  const saidaEm = new Date(Date.now() - 26 * H), entradaEm = new Date(saidaEm - 4 * H);
  await Participacao.bulkCreate((await Missao.findAll()).map((m) => ({ missaoId: m.id, contaId: conta.id, situacao: "finalizada", entradaEm, saidaEm })));
  const falta = () => Participacao.count({ where: { horasOkEm: null } });
  assert.equal(await conexoes(() => ateAcabar(confirmarSozinho, falta)), 1); await confirmarSozinho();
  assert.deepEqual(await um("SELECT count(*)::int AS n, count(DISTINCT participacao_id)::int AS d FROM ganhos"), { n: QUANTAS, d: QUANTAS });
});
