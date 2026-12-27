/** Conta Efí do painel: os pedidos que a tela manda e as respostas que ela lê, com a Efí de mentira de test/apoio/efi-falsa.js. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { anotarProblema } from "../../src/features/pagamentos/problemas.service.js";
import { lancar } from "../../src/features/saldo/saldo-lancar.service.js";
import { cifrarTexto, guardarSenha } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { doFront } from "../apoio/front.js";
import { ligar, novaCredencial, subirGateway, voltar, zerarGateway } from "../apoio/gateway.js";
import { SENHA, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";

const { default: A } = await doFront("services/live/acoes/admin-efi.js"), { default: P } = await doFront("services/live/acoes/admin-pessoas.js"), { balanceOf, problemText, problemValue } = await doFront("lib/admin/efi.js");
let f, hash, n, u, cred;
before(async () => { await subir(); hash = await guardarSenha(SENHA); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => {
  await limpar(); await zerarGateway(f); f.saldo = "0.00"; await M.sequelize.query("TRUNCATE credenciais_gateway CASCADE");
  cred = await novaCredencial(f, { valoresCifrados: cifrarTexto(JSON.stringify({ ...f.credencial, chaveComissao: "11222333000181" })), finais: { chavePix: "•••", chaveComissao: "•••" } });
  const d = await novaEquipe({ dono: true }); await d.conta.update({ senhaHash: hash }); n = d.n; const l = await novaEmpresa(); [u] = l.unidades;
});
/** Manda o que a tela mandaria e devolve o que ela receberia. */
async function tela(acao, ...args) { const [metodo, rota, corpo] = acao.send(...args), r = await n[metodo.toLowerCase()](`/v1${rota}`, corpo); if (r.status >= 300) throw Object.assign(new Error(r.corpo.message), { code: r.corpo.error, status: r.status }); return acao.back ? acao.back(r.corpo) : r.corpo; }
const recarga = (centavos, modo) => M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos, texto: "Pix", chave: randomUUID(), modo }, t));

test("a conferência e o saldo antigo chegam inteiros, e passar o saldo usa o total mostrado", async () => {
  await recarga(50000); await ligar(); f.saldo = "100.00";
  let x = await tela(A.oldBalance); assert.deepEqual([x.total, x.empresas, x.falta], [500, 1, 400]); await assert.rejects(tela(A.passOld, { senha: SENHA, total: x.total }), { code: "falta-na-conta" });
  f.saldo = "560.00"; x = await tela(A.oldBalance); assert.equal(x.falta, 0); await assert.rejects(tela(A.passOld, { senha: "errada", total: x.total })); await tela(A.passOld, { senha: SENHA, total: x.total }); assert.equal((await tela(A.oldBalance)).total, 0);
  const c = await tela(A.checkEfi), b = balanceOf(c); assert.deepEqual([c.naConta, c.devido, b.ok], [560, 500, true]); f.saldo = "300.00"; assert.equal(balanceOf(await tela(A.checkEfi)).ok, false);
});
test("dinheiro bloqueado pela Efí aparece, não vira sobra e a conta da tela fecha", async () => {
  f.saldo = "560.00"; f.bloqueios = { judicial: "20.00", med: "100.50", total: "120.50" };
  try {
    const c = await tela(A.checkEfi), b = balanceOf(c); assert.deepEqual(c.bloqueado, { total: 120.5, contestacao: 100.5, judicial: 20 }); assert.equal(c.sobra, 560 - 120.5 - c.reserva - c.devido); assert.deepEqual(b.rows.at(-1), ["Sobra", c.sobra]);
    f.bloqueios = {}; assert.equal((await tela(A.checkEfi)).bloqueado.total, 0, "sem os campos, zero"); f.bloqueios = { med: "x" }; await assert.rejects(tela(A.checkEfi));
  } finally { f.bloqueios = undefined; }
});
test("comissão, nova tentativa e reserva: a tela entende a resposta", async () => {
  await ligar(); const r = await tela(A.askShare, { senha: SENHA }); assert.equal(typeof r.feita, "boolean"); assert.ok(r.feita || r.porque.length > 5, "sem comissão, diz por quê"); await tela(A.retryOut);
  assert.equal((await n.put(`/v1/equipe/gateway/credenciais/${cred.id}/reserva`, { senha: SENHA, reserva: 80 })).status, 200); assert.equal((await tela(A.checkEfi)).reserva, 80);
  const g = (await n.get("/v1/equipe/gateway")).corpo; assert.equal(g.saida.parada, false); assert.ok(Array.isArray(g.saida.esperam)); assert.ok(Array.isArray((await n.get("/v1/equipe/gateway/comissoes")).corpo.itens));
});
test("Pix que voltou aparece na lista dele, e aviso resolvido some", async () => {
  const a = await novoAutonomo(), rep = await M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", centavos: 8000, taxaCentavos: 0, situacao: "pago", dia: diaEm(agora()), idExterno: randomUUID(), devolucaoAConferirEm: agora(), criadoEm: agora() });
  const v = (await n.get("/v1/equipe/dinheiro/repasses?fila=pixVoltou")).corpo.itens; assert.deepEqual(v.map((p) => p.id), [rep.id]); assert.ok(v[0].nome && v[0].total === 80 && v[0].conferirDevolucao);
  await anotarProblema("sem-dono", "x1", { tipo: "cobranca", centavos: 15000 }); const [p] = (await n.get("/v1/equipe/dinheiro/problemas")).corpo.itens; assert.equal(problemText(p.tipo)[0], "Dinheiro sem dono"); assert.equal(problemValue(p.detalhe), 150);
  await tela(A.solveEfiProblem, p.id); assert.equal((await n.get("/v1/equipe/dinheiro/problemas")).corpo.itens.length, 0);
});
test("desligar com o automático ligado pede confirmação, e depois apaga", async () => {
  await ligar(); const corpo = { senha: SENHA, motivo: "Vou usar outra conta" }, rota = `/v1/equipe/gateway/credenciais/${cred.id}/desligar`;
  const r = await n.post(rota, corpo); assert.deepEqual([r.status, r.corpo.error], [409, "em-uso"]); assert.match(P.turnOffGateway.send.toString(), /mesmoAssim: true/);
  assert.equal((await n.post(rota, { ...corpo, mesmoAssim: true })).status, 200); await cred.reload(); assert.equal(cred.situacao, "desligada"); await voltar();
});
