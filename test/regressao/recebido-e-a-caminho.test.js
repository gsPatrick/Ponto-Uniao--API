/** 25/12/2026. O Pix que ainda esperava o envio somava em "recebido" no resumo, nos gastos, na análise e no extrato. Causa: a mesma lista de situações servia para mostrar o Pix e para dizer que ele chegou. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { instante } from "../../src/utils/tempo.js";
import { subirGateway, zerarGateway } from "../apoio/gateway.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

let f, credencial;
const zerar = async () => { await limpar(); credencial = await zerarGateway(f); };
before(async () => { await subir(); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); }); beforeEach(zerar);
const HOJE = "2027-01-15"; // sexta, já no ano seguinte ao dos Pix da virada
let loja, a;
const ver = async (rota) => { const r = await a.n.get(`/v1/autonomo/${rota}`); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return r.corpo; };
/** Um ganho confirmado, dentro de um Pix. No devolvido, o ganho volta para o próximo. */
async function pix(dia, situacao, { pagoEm = null, modo = "manual", tipo = "semanal", emHoras = -30 } = {}) {
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, pagaAntes: true, modo, pessoas: [[a.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: loja.conta.id, acao: "horas" }, t));
  const g = await M.Ganho.findOne({ where: { missaoId: m.id } });
  const r = await M.Repasse.create({ contaId: a.conta.id, dia, tipo, centavos: g.centavos, situacao, pagoEm, modo, ...(modo === "automatico" && { provedor: "efi", credencialId: credencial.id }), idExterno: randomUUID() });
  if (situacao !== "falhou") await g.update({ repasseId: r.id });
  return r;
}
/** Dois modos na mesma semana: o do gateway saiu, o manual espera a equipe. E um devolvido. */
async function cena() {
  adiantar(instante(HOJE, 720) - agora()); [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  const pago = await pix(HOJE, "pago", { pagoEm: new Date("2027-01-15T14:00:00Z"), modo: "automatico" }), caminho = await pix(HOJE, "enviando", { emHoras: -40 }), falhou = await pix("2027-01-08", "falhou", { emHoras: -50 });
  return { pago, caminho, falhou, valor: pago.centavos / 100 };
}
/** Dia 31/12 nos quatro. Pagos às 23h30 e à 0h30 de Brasília; um a caminho. */
async function virada() {
  adiantar(instante(HOJE, 720) - agora()); [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  const antes = await pix("2026-12-31", "pago", { pagoEm: new Date("2027-01-01T02:30:00Z") }), depois = await pix("2026-12-31", "pago", { pagoEm: new Date("2027-01-01T03:30:00Z"), tipo: "antecipado", emHoras: -40 });
  await pix("2026-12-31", "enviando", { tipo: "antecipado", emHoras: -50 }); return { antes, depois, valor: antes.centavos / 100 };
}

test("resumo: recebido é só o que saiu, e o que falta aparece como a caminho, sem sumir nenhum centavo", async () => {
  const { pago, caminho, falhou, valor } = await cena(), g = await ver("ganhos");
  assert.deepEqual([g.received, g.sending], [{ total: valor, n: 1 }, { total: valor, n: 1 }]);
  assert.equal(Math.round((g.received.total + g.sending.total + g.falhou.total) * 100), pago.centavos + caminho.centavos + falhou.centavos);
  assert.equal(g.ready, falhou.centavos / 100, "o devolvido volta para o próximo Pix"); assert.equal(g.last.length, 2, "o Pix a caminho continua na lista");
});
test("gastos: o que a pessoa recebeu, guarda e sobra não contam o Pix a caminho, e o mês é o do pagamento", async () => {
  const { valor } = await cena(); let v = await ver("gastos?periodo=mes");
  assert.deepEqual([v.recebido, v.aCaminho, v.sobrou], [valor, { total: valor, n: 1 }, valor]);
  await zerar(); await virada(); v = await ver("gastos?periodo=mes"); assert.deepEqual([v.recebido, v.aCaminho.n], [valor, 0]);
  v = await ver("gastos?periodo=anterior"); assert.deepEqual([v.recebido, v.aCaminho.n], [valor, 1]);
});
test("análise: totais, valor por hora e mês anterior só com o que saiu; o gráfico diz o que espera o envio", async () => {
  const { valor } = await cena(); let v = await ver("ganhos/analise?periodo=tudo");
  assert.deepEqual([v.total, v.missoes, v.horas, v.aCaminho], [valor, 1, 4, { total: valor, n: 1 }]); assert.deepEqual(v.semanas.filter((s) => s.id).map((s) => s.situacao).sort(), ["enviando", "pago"]);
  await zerar(); await virada(); v = await ver("ganhos/analise?periodo=mes"); assert.deepEqual([v.total, v.antes, v.aCaminho.n], [valor, valor, 0]);
});
test("extrato, planilha e informe: o total é o que saiu, no mês e no ano em que saiu; a lista continua inteira", async () => {
  const { valor } = await cena(); let v = await ver("ganhos/extrato");
  assert.deepEqual([v.total, v.itens.length, v.soma, v.missoes, v.aCaminho], [2, 2, valor, 1, { total: valor, n: 1 }]);
  const linhas = async (q = "") => (await ver(`ganhos/extrato.csv${q}`)).toString().trim().split("\r\n").length - 1;
  assert.equal(await linhas(), 1); assert.equal(await linhas(`?id=${v.itens.find((p) => p.situacao === "enviando").id}`), 1, "um Pix só ainda pode ser baixado");
  await zerar(); const { antes, depois } = await virada(); v = await ver("ganhos/extrato");
  assert.deepEqual(v.meses.map((m) => [m.mes, m.total, m.n, m.aCaminho.n]), [["2027-01", valor, 1, 0], ["2026-12", valor, 2, 1]]);
  assert.deepEqual((await ver("ganhos/extrato?mes=2027-01")).itens.map((p) => p.id), [depois.id]); assert.equal((await ver("ganhos/extrato?ano=2026")).itens.some((p) => p.id === antes.id), true);
  const ano = async (n) => (await ver(`ganhos/informe?ano=${n}`)).total; assert.deepEqual([await ano(2026), await ano(2027)], [valor, valor]);
  const { pagamentos: { informes } } = (await a.n.get("/v1/documentos")).corpo; assert.deepEqual(informes.map((i) => [i.ano, i.total]), [["2027", valor], ["2026", valor]]);
});
