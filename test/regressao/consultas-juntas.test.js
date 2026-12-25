/**
 * 25/12/2026. O agendador travava os grupos de tarefas ao mesmo tempo na mesma conexão, e o `pg` avisava "client is already executing a query",
 * que vira erro na versão 9. Uma conexão, uma consulta por vez: vale para a conexão da trava e para quem divide uma transação.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import pg from "pg";
import { criarAgendador } from "../../src/queues/agendador.js";
import { TAREFAS } from "../../src/queues/tarefas.js";
import { descer, limpar, modelos, novoAutonomo, subir } from "../apoio/index.js";

/** Mais rigoroso que o aviso, que só sai com três na fila e uma vez por processo: aqui, a segunda já conta. */
const consultar = pg.Client.prototype.query, juntas = [], avisos = [];
const anotar = (a) => { if (/already executing a query/.test(a.message)) avisos.push(a.message); };
before(async () => {
  await subir(); process.on("warning", anotar);
  pg.Client.prototype.query = function (...a) { if (this._activeQuery || this._queryQueue.length) juntas.push(String(a[0]?.text ?? a[0])); return consultar.apply(this, a); };
});
after(async () => { pg.Client.prototype.query = consultar; process.off("warning", anotar); await descer(); });
beforeEach(async () => { await limpar(); await modelos.sequelize.query("DELETE FROM tarefas"); juntas.length = avisos.length = 0; });
const certo = async () => { await new Promise(setImmediate); assert.deepEqual([juntas, avisos], [[], []]); };

test("o vigia acusa duas consultas juntas na mesma transação", async () => {
  await modelos.sequelize.transaction((transaction) => Promise.all([1, 2].map((n) => modelos.sequelize.query(`SELECT ${n}`, { transaction }))));
  assert.equal(juntas.length, 1); // só duas: com três o aviso sairia aqui, e ele sai uma vez por processo
});
test("os grupos de tarefas andam juntos sem dividir a conexão no mesmo instante", async () => {
  let dentro = 0, maior = 0;
  const fazer = async () => { maior = Math.max(maior, ++dentro); await new Promise((r) => setTimeout(r, 30)); dentro -= 1; };
  const ag = criarAgendador(Array.from({ length: 8 }, (_, i) => ({ grupo: `g${i}`, nome: `t${i}`, quando: () => new Date(0), fazer })));
  assert.equal((await ag.rodar()).length, 8); await ag.parar();
  assert.ok(maior > 1, "um grupo não espera o outro acabar"); await certo();
});
test("a lista inteira de tarefas roda sem duas consultas na mesma conexão", async () => {
  const ag = criarAgendador(TAREFAS); assert.equal((await ag.rodar()).length, TAREFAS.length); await ag.parar(); await certo();
});
/** Dois `include` com `separate: true` também viram duas consultas juntas, e aí não há Promise.all no nosso código para procurar. */
test("pedir a revisão da conta pela segunda vez responde 409 sem duas consultas na mesma conexão", async () => {
  const { n, conta } = await novoAutonomo(); await conta.update({ situacao: "desativada", motivo: "Dois cadastros." });
  assert.equal((await n.post("/v1/conta/revisao", { texto: "É engano, sou uma pessoa só." })).status, 201); juntas.length = 0;
  assert.equal((await n.post("/v1/conta/revisao", { texto: "É engano, sou uma pessoa só." })).corpo.error, "ja-pedida"); await certo();
});
/** O que vem entre os parênteses de cada Promise.all e Promise.allSettled. */
function* juntos(codigo) {
  for (const { index, 0: nome } of codigo.matchAll(/Promise\.all(Settled)?\(/g)) {
    let i = index + nome.length;
    for (let abertos = 1; abertos && i < codigo.length; i++) abertos += codigo[i] === "(" ? 1 : codigo[i] === ")" ? -1 : 0;
    yield codigo.slice(index, i);
  }
}
test("nenhum Promise.all do código recebe a transação de fora", () => {
  const divide = (trecho) => /\btransaction\b/.test(trecho.replaceAll("sequelize.transaction(", "")) && !/async \(transaction\)|\(transaction\) =>/.test(trecho);
  assert.ok(divide([...juntos("x = await Promise.all([a(id, transaction), b(id)]);")][0]));
  const raiz = new URL("../../src/", import.meta.url), ruins = [];
  for (const arquivo of readdirSync(raiz, { recursive: true }).filter((a) => a.endsWith(".js"))) for (const trecho of juntos(readFileSync(new URL(arquivo, raiz), "utf8"))) if (divide(trecho)) ruins.push(`${arquivo}: ${trecho.slice(0, 90)}`);
  assert.deepEqual(ruins, []);
});
