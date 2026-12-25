/** O id do Pix é o que impede pagar duas vezes: repetido, vale o que a Efí diz dele; id novo, só com o anterior encerrado. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { enviar } from "../../../src/features/pagamentos/pix.service.js";
import { idEnvioDe } from "../../../src/providers/pagamentos/efi/ids.js";
import { cifrarTexto } from "../../../src/utils/cripto.js";
import { subirGateway, zerarGateway } from "../../apoio/gateway.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir } from "../../apoio/index.js";

let f, credencial, a, eq;
before(async () => { await subir(); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); credencial = await zerarGateway(f); a = await novoAutonomo(); eq = await novaEquipe(); });
/** Um crédito aberto, sem ganho dentro: o que importa aqui é o id. */
const aberto = async (campos) => M.Repasse.create({ id: randomUUID(), contaId: a.conta.id, dia: "2026-12-25", tipo: "antecipado", centavos: 1000, taxaCentavos: 0, situacao: "enviando", motivo: "", idExterno: `cred-${randomUUID()}-1`, chaveMascarada: "•", modo: "automatico", provedor: "efi", credencialId: credencial.id, ...campos });
const naEfi = (r, status) => { const id = idEnvioDe(r.idExterno); if (f.envios.has(id)) f.envios.get(id).status = status; else f.envios.set(id, { idEnvio: id, valor: "10.00", status, horario: {} }); };
const trocar = () => a.autonomo.update({ pixTipo: "email", pixCifrado: cifrarTexto("nova@exemplo.com") }), reenviar = (r) => eq.n.post(`/v1/equipe/dinheiro/repasses/${r.id}/reenviar`, {}, { "idempotency-key": randomUUID() });

test("chave nova e id repetido: vale o que a Efí diz daquele id, e nenhum débito novo sai", async () => {
  for (const [status, fica] of [["REALIZADO", "pago"], ["EM_PROCESSAMENTO", "enviando"], ["NAO_REALIZADO", "falhou"]]) { const r = await aberto(); naEfi(r, status); await trocar(); await enviar(r); await r.reload(); assert.equal(r.situacao, fica, status); assert.match(r.idExterno, /-1$/); }
  assert.equal(f.debitos.length, 0);
});
test("a Efí diz que o id é repetido e a consulta ainda não o acha: espera, sem falhar e sem id novo", async () => {
  const r = await aberto(); f.defeito = (p) => (p.metodo === "PUT" ? { status: 409, nome: "id_envio_duplicado" } : null); await trocar(); await enviar(r); await r.reload(); assert.deepEqual([r.situacao, r.idExterno.slice(-2)], ["enviando", "-1"]); assert.equal((await reenviar(r)).status, 409);
});
test("reenviar com id novo: só se a Efí encerrou o anterior; em aberto, paga ou sem resposta, não", async () => {
  const r = await aberto({ situacao: "falhou" }); naEfi(r, "EM_PROCESSAMENTO"); assert.deepEqual([(await reenviar(r)).corpo.error, (await r.reload()).idExterno.slice(-2)], ["anterior-em-aberto", "-1"]);
  f.defeito = () => "cair-antes"; assert.equal((await reenviar(r)).status, 502); f.defeito = null; assert.equal((await r.reload()).idExterno.slice(-2), "-1");
  naEfi(r, "NAO_REALIZADO"); assert.equal((await reenviar(r)).status, 200); await r.reload(); assert.equal(r.idExterno.slice(-2), "-2"); assert.equal(f.debitos.length, 1);
  const p = await aberto({ situacao: "falhou" }); naEfi(p, "REALIZADO"); assert.equal((await reenviar(p)).corpo.error, "anterior-em-aberto"); await p.reload(); assert.deepEqual([p.situacao, p.idExterno.slice(-2)], ["pago", "-1"]); assert.equal(f.debitos.length, 1);
});
