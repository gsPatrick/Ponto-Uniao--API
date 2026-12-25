/** O endereço dos avisos é público. Só o segredo dele abre, e quem erra não descobre nada. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { sequelize } from "../../src/models/index.js";
import { enderecoDoAviso, ligar, novaCredencial, subirGateway, zerarGateway } from "../apoio/gateway.js";
import { descer, limpar, modelos as M, navegador, subir } from "../apoio/index.js";

let f, c;
before(async () => { await subir(); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); c = await zerarGateway(f); await ligar(); });
const fila = async () => (await sequelize.query("SELECT * FROM avisos_gateway"))[0];
const TXID = "0".repeat(32), corpo = { pix: [{ txid: TXID, infoPagador: "Maria Marcada", valor: "10.00", chave: "marcada@exemplo.com", pagador: { cpf: "52998224725" } }] };

test("segredo errado, de outra credencial, credencial desligada ou que não existe: a mesma recusa, sem falar com a Efí", async () => {
  const n = navegador(), outra = await novaCredencial({ ...f, credencial: { ...f.credencial, segredoDoAviso: "o-segredo-da-outra" } }, { situacao: "rascunho" }), respostas = [];
  for (const url of [`/v1/pagamentos/aviso/${c.id}/errado`, `/v1/pagamentos/aviso/${c.id}/o-segredo-da-outra/pix`, `/v1/pagamentos/aviso/${outra.id}/${f.credencial.segredoDoAviso}`, `/v1/pagamentos/aviso/${randomUUID()}/${f.credencial.segredoDoAviso}`]) respostas.push(await n.post(url, corpo));
  await c.update({ situacao: "desligada", valoresCifrados: null, desligadaEm: new Date(), motivo: "x" }); respostas.push(await n.post(enderecoDoAviso(f, c), corpo));
  for (const r of respostas) assert.deepEqual([r.status, r.corpo], [401, respostas[0].corpo]); assert.equal((await fila()).length, 0); assert.equal(f.pedidos.length, 0); assert.equal((await M.CredencialGateway.findByPk(c.id)).avisoEm, null);
});
test("guarda só o nosso id: nada de nome, chave, CPF ou valor, e marca que o endereço funciona", async () => {
  assert.equal((await navegador().post(enderecoDoAviso(f, c), corpo)).status, 200); const linhas = await fila(); assert.equal(linhas.length, 1); const tudo = JSON.stringify(linhas);
  for (const s of ["Marcada", "marcada@", "52998224725", "10.00", f.credencial.segredoDoAviso]) assert(!tudo.includes(s), s); assert((await M.CredencialGateway.findByPk(c.id)).avisoEm);
});
test("dez avisos iguais ao mesmo tempo viram uma linha na fila", async () => {
  const rs = await Promise.all(Array.from({ length: 10 }, () => navegador().post(enderecoDoAviso(f, c), corpo))); assert(rs.every((r) => r.status === 200)); const linhas = await fila(); assert.equal(linhas.length, 1); assert.equal(linhas[0].vezes, 10);
});
test("corpo que não é um aviso responde 200 ou 400, e nunca derruba a API", async () => {
  for (const b of [{}, { pix: "x" }, { pix: [1, null, { txid: {} }, { gnExtras: { idEnvio: [] } }] }]) assert.equal((await navegador().post(enderecoDoAviso(f, c), b)).status, 200, JSON.stringify(b)); assert.equal((await navegador().post(enderecoDoAviso(f, c), { pix: Array(501).fill({ txid: TXID }) })).status, 400); assert.equal((await fila()).length, 0);
});
