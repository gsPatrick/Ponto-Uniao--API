import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { limpar as limpeza } from "../../src/features/tarefas/limpeza.service.js";
import { ler } from "../../src/providers/armazenamento/index.js";
import { descer, limpar, modelos as M, novoAutonomo, subir } from "../apoio/index.js";
import { anexar, FOTO, PDF, PEDIDO } from "../apoio/anexos.js";

before(subir); after(descer); beforeEach(limpar);
test("o mesmo anexo em duas mensagens ao mesmo tempo entra em uma só, inteira", async () => {
  const { n } = await novoAutonomo(); for (let i = 0; i < 8; i++) { await M.Pedido.destroy({ where: {} }); const [a, b] = [await anexar(n), await anexar(n)]; const rs = await Promise.all([[a, b], [b, a]].map((anexos) => n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos }))); assert.deepEqual(rs.map((r) => r.status).sort(), [201, 422]); assert.equal(await M.Anexo.count({ where: { pedidoId: (await M.Pedido.findOne()).id } }), 2); assert.equal(await M.Pedido.count(), 1); }
});
test("tirar e enviar ao mesmo tempo: ou saiu, ou foi, e o que foi abre", async () => {
  const { n } = await novoAutonomo(); for (let i = 0; i < 10; i++) { const id = await anexar(n, PDF, "a.pdf"); const [tirou, foi] = await Promise.all([n.delete(`/v1/suporte/anexos/${id}`), n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [id] })]); assert([204, 404].includes(tirou.status)); assert.equal(foi.status, tirou.status === 204 ? 422 : 201); if (foi.status === 201) assert((await ler(id)).equals(PDF)); }
});
test("a limpeza passando na hora do envio não leva o anexo da mensagem", async () => {
  const { n } = await novoAutonomo(); for (let i = 0; i < 10; i++) { const id = await anexar(n, PDF, "a.pdf"); await M.sequelize.query("UPDATE arquivos SET atualizado_em = now() - interval '2 days' WHERE id = :id", { replacements: { id } }); const [r] = await Promise.all([n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [id] }), limpeza()]); if (r.status === 201) assert((await n.get(`/v1/suporte/anexos/${id}`)).corpo.equals(PDF)); else assert.equal(r.status, 422); }
});
test("repetir com a mesma chave não manda duas vezes", async () => {
  const { n } = await novoAutonomo(); const { id } = (await n.post("/v1/suporte/pedidos", PEDIDO)).corpo, a = await anexar(n, FOTO); const vezes = []; for (let i = 0; i < 2; i++) vezes.push(await n.post(`/v1/suporte/pedidos/${id}/mensagens`, { anexos: [a] }, { "idempotency-key": "m1" })); assert.deepEqual(vezes.map((r) => r.status), [201, 201]); assert.equal(await M.Mensagem.count(), 1);
});
