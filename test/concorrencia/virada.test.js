/** Duas pessoas trocando o modo, uma empresa publicando e recargas no meio: cada registro fica inteiro de um lado só. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regra } from "../../src/config/regras.js";
import { tratarAvisos } from "../../src/features/pagamentos/avisos-tratar.service.js";
import { conferirPendentes } from "../../src/features/pagamentos/conferir.service.js";
import { lancar, partesDoSaldo } from "../../src/features/saldo/saldo-lancar.service.js";
import { txidDe } from "../../src/providers/pagamentos/efi/ids.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { enderecoDoAviso, ligar, novaCredencial, subirGateway, zerarGateway } from "../apoio/gateway.js";
import { SENHA, descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

const REGRAS = "/v1/equipe/regras", tx = (fn) => M.sequelize.transaction(fn);
let f, hash, a, b, l, u, credencial;
before(async () => { await subir(); hash = await guardarSenha(SENHA); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => {
  await limpar(); await zerarGateway(f); await M.sequelize.query("TRUNCATE credenciais_gateway CASCADE"); credencial = await novaCredencial(f, { avisoEm: agora(), finais: { chavePix: "•••", chaveComissao: "•••" } });
  for (const quem of ["advogado", "contador", "gateway"]) await M.ParecerGateway.create({ quem, ok: true, dia: diaEm(agora()), nota: "Respondeu por escrito." });
  [a, b] = [await novaEquipe({ dono: true }), await novaEquipe({ dono: true })]; for (const x of [a, b]) await x.conta.update({ senhaHash: hash }); l = await novaEmpresa(); [u] = l.unidades;
});
const salvar = (x, modo, base) => x.n.post(REGRAS, { base, valores: { MODO_FINANCEIRO: modo }, motivo: "Motivo escrito para o teste.", senha: SENHA });
const publicar = () => l.n.post("/v1/empresa/missoes", { roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start: 8, hours: 4, seats: 1 }, { "idempotency-key": randomUUID() });
const recarga = (value) => l.n.post("/v1/empresa/saldo/recargas", { unit: u.id, value }, { "idempotency-key": randomUUID() });
const por = (centavos, modo) => tx((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos, texto: "Pix", chave: randomUUID(), modo }, t));

test("dois donos ligam juntos: uma versão só, e o segundo não desfaz nem repete", async () => {
  const base = await M.RegraVersao.max("versao"), rs = await Promise.all([salvar(a, "automatico", base), salvar(b, "automatico", base)]); assert(rs.every((r) => [200, 201].includes(r.status)), JSON.stringify(rs.map((r) => r.corpo))); assert.equal(await M.RegraVersao.max("versao"), base + 1); assert.equal(regra.MODO_FINANCEIRO, "automatico");
  assert.equal(await M.Auditoria.count({ where: { acao: "regras.publicar" } }), 1);
});
test("um liga e o outro volta com a tela velha: o segundo lê o que mudou, e nada se perde calado", async () => {
  await ligar(); const base = await M.RegraVersao.max("versao"); assert((await salvar(a, "manual", base)).status < 300); const r = await b.n.post(REGRAS, { base, valores: { MODO_FINANCEIRO: "automatico", LIMITE_AVISO_PCT: 71 }, motivo: "Motivo escrito para o teste.", senha: SENHA }); assert.deepEqual([r.status, r.corpo.error], [409, "regra-mudou"]); assert.equal(regra.MODO_FINANCEIRO, "manual");
});
test("publicações e recargas no meio das trocas: cada uma inteira de um lado, e a soma fecha", async () => {
  await por(50000, "manual"); await por(50000, "automatico"); const troca = async () => { for (let i = 0; i < 3; i++) for (const m of ["automatico", "manual"]) { const r = await salvar(i % 2 ? a : b, m, await M.RegraVersao.max("versao")); assert(r.status < 300, JSON.stringify(r.corpo)); } };
  const [, ...feitos] = await Promise.all([troca(), ...Array.from({ length: 6 }, publicar), ...Array.from({ length: 6 }, (_, i) => recarga(100 + i))]); assert(feitos.every((r) => r.status < 500 || r.status === 502), JSON.stringify(feitos.map((r) => r.corpo)));
  for (const m of await M.Missao.findAll()) { const vs = await M.Movimento.findAll({ where: { chave: `publicar:${m.lote}` } }); assert.equal(vs.length, 1); assert.equal(vs[0].modo, m.modo); }
  for (const c of await M.Cobranca.findAll()) assert.equal(c.modo === "automatico", c.provedor === "efi" && c.credencialId === credencial.id, JSON.stringify(c));
  const gasto = -(await M.Movimento.sum("centavos", { where: { tipo: "missao" } }) ?? 0), { manual, automatico } = await partesDoSaldo(u.id); assert.equal(manual + automatico + gasto, 100000); assert(manual >= 0 && automatico >= 0);
});
test("o mesmo aviso em vinte pedidos, com cinco cópias da tarefa e a conferência ao mesmo tempo: um crédito", async () => {
  await ligar(); const r = await recarga(500); assert(r.status < 300, JSON.stringify(r.corpo)); const c = await M.Cobranca.findByPk(r.corpo.id), txid = txidDe(c.idExterno); f.pagar(txid);
  const avisar = () => navegador().post(enderecoDoAviso(f, credencial), { pix: [{ endToEndId: "E1", txid }] }); const vindos = await Promise.all([...Array.from({ length: 20 }, avisar), ...Array.from({ length: 5 }, () => tratarAvisos()), conferirPendentes()]); assert(vindos.slice(0, 20).every((x) => x.status === 200)); await Promise.all([tratarAvisos(), tratarAvisos(), conferirPendentes()]);
  assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: 50000 }); assert.equal(await M.Movimento.count(), 1);
});
