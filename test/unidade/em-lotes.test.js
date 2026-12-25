import assert from "node:assert/strict";
import { test } from "node:test";
import { ConnectionAcquireTimeoutError } from "sequelize";
import { cadaUm, emLotes } from "../../src/utils/cada-um.js";

/** Uma fila que lembra o que já foi feito, como o banco. */
function fila(n, { ruins = [], erro = (i) => new Error(`ruim ${i}`), aoFazer = () => {} } = {}) {
  const f = { feitos: [], tentados: [], lotes: [], juntos: 0, maximo: 0 };
  f.buscar = async (ultimo, lote) => {
    const itens = Array.from({ length: n }, (_, id) => ({ id })).filter((x) => !f.feitos.includes(x.id) && (!ultimo || x.id > ultimo.id)).slice(0, lote);
    f.lotes.push(itens.length); return itens;
  };
  f.fazer = async ({ id }) => {
    f.tentados.push(id); f.maximo = Math.max(f.maximo, ++f.juntos); await new Promise(setImmediate); f.juntos--;
    if (ruins.includes(id)) throw erro(id);
    f.feitos.push(id); aoFazer(id);
  };
  return f;
}
test("em lotes: busca poucos por vez, faz um de cada vez, e cada item uma vez só", async () => {
  const f = fila(25);
  assert.equal(await emLotes(f.buscar, f.fazer, { lote: 10 }), 25);
  assert.deepEqual([f.lotes, f.maximo, f.tentados.length], [[10, 10, 5], 1, 25]);
});
test("em lotes: acabou o tempo, para no meio sem erro, e a próxima vez continua", async () => {
  const f = fila(25, { aoFazer: () => { const fim = performance.now() + 5; while (performance.now() < fim); } });
  const antes = await emLotes(f.buscar, f.fazer, { lote: 10, segundos: 0.03 });
  assert(antes > 0 && antes < 25, `fez ${antes}`);
  assert.equal(antes + await emLotes(f.buscar, f.fazer, { lote: 10 }), 25); assert.equal(new Set(f.tentados).size, f.tentados.length);
});
test("em lotes: um lote inteiro ruim não segura os de trás, e o erro aparece no fim", async () => {
  const f = fila(25, { ruins: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] });
  await assert.rejects(emLotes(f.buscar, f.fazer, { lote: 10 }), /10 de 25 falharam.*ruim 0/); assert.equal(f.feitos.length, 15);
});
test("sem conexão livre, a tarefa para na hora em vez de insistir com todos os outros", async () => {
  const opcoes = { ruins: [3], erro: () => new ConnectionAcquireTimeoutError(new Error("sem vez")) }, a = fila(25, opcoes), b = fila(25, opcoes);
  await assert.rejects(emLotes(a.buscar, a.fazer, { lote: 10 }), /1 de 4 falharam/); assert.deepEqual(a.tentados, [0, 1, 2, 3]);
  await assert.rejects(cadaUm(await b.buscar(null, 25), b.fazer, { juntos: 1 }), /1 de 4 falharam/); assert.equal(b.tentados.length, 4);
});
