/** Recarga pelo gateway, contra a Efí falsa: o código, o aviso repetido, fora de ordem e perdido, e o crédito uma vez só. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { tratarAvisos } from "../../../src/features/pagamentos/avisos-tratar.service.js";
import { conferirPendentes } from "../../../src/features/pagamentos/conferir.service.js";
import { aplicarPix } from "../../../src/features/pagamentos/pix.service.js";
import { partesDoSaldo } from "../../../src/features/saldo/saldo-lancar.service.js";
import { idEnvioDe, txidDe } from "../../../src/providers/pagamentos/efi/ids.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { enderecoDoAviso, ligar, subirGateway, voltar, zerarGateway } from "../../apoio/gateway.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novoAutonomo, subir } from "../../apoio/index.js";

let f, credencial, l, u; const banco = () => navegador(), MIN = 6e4;
before(async () => { await subir(); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); credencial = await zerarGateway(f); await ligar(); l = await novaEmpresa(); [u] = l.unidades; });
const pedir = (valor = 500) => l.n.post("/v1/empresa/saldo/recargas", { unit: u.id, value: valor }, { "idempotency-key": randomUUID() });
const pedida = async (valor) => { const r = await pedir(valor); assert(r.status < 300, JSON.stringify(r.corpo)); return M.Cobranca.findByPk(r.corpo.id); };
const corpo = (c, extra) => ({ pix: [{ endToEndId: "E1", txid: txidDe(c.idExterno), chave: "x", valor: "999999.99", horario: "2026-12-25T12:00:00.000Z", infoPagador: "Nome de Alguém", ...extra }] });
const avisar = async (b, fim) => { const r = await banco().post(enderecoDoAviso(f, credencial, fim), b); assert.equal(r.status, 200, JSON.stringify(r.corpo)); };
const saldo = async () => (await partesDoSaldo(u.id)); const recebida = () => M.Movimento.count({ where: { tipo: "recarga" } });
const avisosDeRecarga = () => M.Evento.count({ where: { empresaId: l.empresa.id } });

test("a recarga nasce na conta do gateway, com o código, sem mandar para a chave do manual", async () => {
  const r = await pedir(); assert(r.status < 300, JSON.stringify(r.corpo)); assert.match(r.corpo.codigo, /^00020101FALSO/); assert.equal(r.corpo.pix, null); assert.equal(r.corpo.fase, "aguardando"); assert.deepEqual([r.corpo.automatica, r.corpo.pedeComprovante], [true, false]);
  const c = await M.Cobranca.findByPk(r.corpo.id); assert.deepEqual([c.modo, c.provedor, c.credencialId, c.situacao], ["automatico", "efi", credencial.id, "aberta"]); assert.equal(f.cobs.get(txidDe(c.idExterno)).valor.original, "500.00");
  assert.equal((await pedida()).id, c.id, "voltar à folha é o mesmo pedido"); assert.equal(f.cobs.size, 1); assert.deepEqual(await saldo(), { manual: 0, automatico: 0 });
  assert.equal((await l.n.put(`/v1/empresa/saldo/recargas/${c.id}/informada`, {})).status >= 400, true);
});
test("o mesmo aviso dez vezes, um depois do outro e dez dentro de um só: um crédito e um aviso para a empresa", async () => {
  const c = await pedida(); f.pagar(txidDe(c.idExterno)); for (let i = 0; i < 10; i++) { await avisar(corpo(c), i % 2 ? "/pix" : ""); if (i % 3 === 0) await tratarAvisos(); }
  await avisar({ pix: Array.from({ length: 10 }, () => corpo(c).pix[0]) }); adiantar(MIN); await tratarAvisos(); await conferirPendentes();
  assert.deepEqual(await saldo(), { manual: 0, automatico: 50000 }); assert.equal(await recebida(), 1); assert.equal(await avisosDeRecarga(), 1); assert.equal(await M.Auditoria.count({ where: { acao: { [M.sequelize.Sequelize.Op.like]: "pagamento.problema%" } } }), 0);
});
test("vale o valor da consulta: aviso com valor mentiroso, de quem não pagou e de cobrança que não é nossa", async () => {
  const c = await pedida(); await avisar(corpo(c)); await avisar({ pix: [{ txid: randomUUID().replaceAll("-", "") }, { txid: "loja123" }, { gnExtras: { idEnvio: "umpixpeloaplicativo" } }, null] }); await avisar({ evento: "teste_webhook" });
  for (let i = 0; i < 12; i++) { await tratarAvisos(); adiantar(11 * MIN); } assert.deepEqual(await saldo(), { manual: 0, automatico: 0 }); assert.equal(await M.Auditoria.count({ where: { acao: "pagamento.problema.sem-dono" } }), 0);
  f.pagar(txidDe(c.idExterno)); await avisar(corpo(c)); await tratarAvisos(); assert.equal((await saldo()).automatico, 50000);
});
test("chegou outro aviso enquanto o primeiro era olhado: ele é olhado de novo, e nada se perde", async () => {
  const c = await pedida(); await avisar(corpo(c)); let uma = true;
  f.defeito = (p) => { if (uma && p.metodo === "GET") { uma = false; return { mentir: (r) => { avisarDepois = avisar(corpo(c)).then(() => f.pagar(txidDe(c.idExterno))); return r; } }; } return null; }; let avisarDepois;
  await tratarAvisos(); await avisarDepois; f.defeito = null; await tratarAvisos(); adiantar(MIN); await tratarAvisos(); assert.equal((await saldo()).automatico, 50000);
});
test("fora de ordem: pago antes de o código ficar gravado, vencida e depois paga, paga e depois removida", async () => {
  f.defeito = (p) => (p.metodo === "PUT" ? "cair-depois" : null); assert.equal((await pedir()).status, 502); f.defeito = null; const c = await M.Cobranca.findOne(); assert.equal(c.codigo, "");
  f.pagar(txidDe(c.idExterno)); await avisar(corpo(c)); await tratarAvisos(); assert.equal((await saldo()).automatico, 50000);
  const d = await pedida(700); await d.update({ situacao: "vencida" }); f.pagar(txidDe(d.idExterno)); await avisar(corpo(d)); await tratarAvisos(); assert.equal((await saldo()).automatico, 120000);
  f.cobs.get(txidDe(d.idExterno)).status = "REMOVIDA_PELO_PSP"; await avisar(corpo(d)); await tratarAvisos(); await d.reload(); assert.equal(d.situacao, "paga"); assert.equal((await saldo()).automatico, 120000);
});
test("o aviso se perdeu: a conferência credita, mesmo se a empresa tinha cancelado o pedido", async () => {
  const [c, d] = [await pedida(), await pedida(700)]; await d.update({ situacao: "cancelada" }); for (const x of [c, d]) f.pagar(txidDe(x.idExterno));
  adiantar(61 * MIN); await conferirPendentes(); await conferirPendentes(); assert.equal((await saldo()).automatico, 120000); assert.equal(await recebida(), 2);
});
test("a Efí fora do ar: o aviso espera e é tratado depois, e a empresa recebe um texto claro ao pedir", async () => {
  const c = await pedida(); f.pagar(txidDe(c.idExterno)); await avisar(corpo(c)); f.defeito = () => "cair-antes"; await tratarAvisos(); assert.equal((await saldo()).automatico, 0); const r = await pedir(900); assert.equal(r.status, 502);
  f.defeito = null; await tratarAvisos(); assert.equal((await saldo()).automatico, 0, "ainda não é a hora"); adiantar(MIN); await tratarAvisos(); assert.equal((await saldo()).automatico, 50000);
});
test("veio outro valor: nada entra sozinho, e a equipe confirma com o que o gateway diz, uma vez", async () => {
  const c = await pedida(), eq = await novaEquipe(), url = `/v1/equipe/dinheiro/recargas/${c.id}/confirmar`; const cedo = await eq.n.post(url, { recebido: 500 }); assert.deepEqual([cedo.status, cedo.corpo.error], [409, "nao-chegou"]);
  f.pagar(txidDe(c.idExterno), "300.00"); await avisar(corpo(c)); await tratarAvisos(); assert.equal((await saldo()).automatico, 0); assert.equal(await M.Auditoria.count({ where: { acao: "pagamento.problema.valor-diferente" } }), 1);
  assert((await eq.n.post(url, { recebido: 500 })).status < 300); assert.deepEqual(await saldo(), { manual: 0, automatico: 30000 });
});
test("sem credencial ativa, a recarga nova não vira manual escondido; de volta ao manual, a que estava aberta termina no gateway", async () => {
  const c = await pedida(); await voltar(); const m = await pedida(); assert.notEqual(m.id, c.id); assert.equal(m.modo, "manual"); f.pagar(txidDe(c.idExterno)); await avisar(corpo(c)); await tratarAvisos(); assert.deepEqual(await saldo(), { manual: 0, automatico: 50000 });
  await ligar(); await credencial.update({ situacao: "antiga", antigaAte: new Date(Date.now() + 9e9) }); assert.equal((await pedir(900)).status, 502); assert.equal(await M.Cobranca.count(), 2);
});
test("Pix de saída: os avisos em qualquer ordem dão no mesmo, e o da tentativa antiga não mexe na nova", async () => {
  const a = await novoAutonomo(), id = randomUUID(), r = await M.Repasse.create({ id, contaId: a.conta.id, dia: "2026-12-25", tipo: "antecipado", centavos: 1000, taxaCentavos: 0, situacao: "enviando", motivo: "", idExterno: `pix-${id}-2`, chaveMascarada: "•", modo: "automatico", provedor: "efi", credencialId: credencial.id });
  const envio = (n) => idEnvioDe(`pix-${id}-${n}`), por = (n, status) => f.envios.set(envio(n), { idEnvio: envio(n), valor: "10.00", status, horario: {} }), aviso = (n) => ({ pix: [{ endToEndId: "E", valor: "10.00", tipo: "SOLICITACAO", status: "REALIZADO", gnExtras: { idEnvio: envio(n) } }] });
  por(1, "NAO_REALIZADO"); por(2, "EM_PROCESSAMENTO"); await avisar(aviso(1)); await avisar(aviso(2)); await tratarAvisos(); await r.reload(); assert.equal(r.situacao, "enviando"); assert.equal(await M.Auditoria.count({ where: { acao: "pagamento.problema.sem-dono" } }), 0);
  por(2, "REALIZADO"); adiantar(MIN); await tratarAvisos(); await r.reload(); assert.equal(r.situacao, "pago"); await avisar(aviso(1)); await avisar(aviso(2)); await tratarAvisos(); await r.reload(); assert.equal(r.situacao, "pago"); await aplicarPix({ id: r.idExterno, situacao: "pago", centavos: 1000 });
});
