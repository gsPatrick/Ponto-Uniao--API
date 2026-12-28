/** 28/12/2026. Com muita gente usando, o pedido não pode mandar nada na hora: ele grava, e a fila manda. Estes testes seguram essa regra. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { avisarEmTurmas } from "../../src/features/avisos/avisar.service.js";
import { distribuirTudo } from "../../src/features/avisos/avisos-distribuir.service.js";
import { entregarNoAparelho, entregarNoEmail } from "../../src/features/avisos/avisos-entregar.service.js";
import { mandarEmail, mandarEmails } from "../../src/features/emails/emails.service.js";
import { entregarEmails } from "../../src/features/emails/emails-fila.service.js";
import { criarVez } from "../../src/middlewares/vez.js";
import { enviados } from "../../src/providers/email/index.js";
import { fila } from "../../src/queues/acordar.js";
import { criarAgendador } from "../../src/queues/agendador.js";
import { aCada } from "../../src/queues/horarios.js";
import { criarFila } from "../../src/utils/pesado.js";
import { EventEmitter } from "node:events";
import { contarConsultas, descer, limpar, modelos as M, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const comFila = async (fn) => { fila.ligada = true; try { return await fn(); } finally { fila.ligada = false; } };
const respiro = () => new Promise((r) => setImmediate(r));

test("com a fila ligada, o pedido só grava o e-mail: quem manda é a fila", async () => {
  await comFila(() => mandarEmail("ana@exemplo.com", "senha-mudou"));
  assert.equal(enviados.length, 0); assert.equal((await M.Email.findOne()).situacao, "esperando");
  assert.equal(await entregarEmails(), 1); assert.equal(enviados.length, 1);
});
test("o código que alguém espera passa na frente dos avisos que chegaram antes", async () => {
  await comFila(async () => {
    await mandarEmails(Array.from({ length: 30 }, (_, i) => ({ para: `p${i}@exemplo.com`, modelo: "senha-mudou" })));
    await mandarEmail("ana@exemplo.com", "codigo-senha", { codigo: "482913", minutos: 10 }, { valeMin: 10 });
  });
  await entregarEmails(); assert.equal(enviados.length, 31);
  assert(enviados.findIndex((e) => e.para === "ana@exemplo.com") < 12, "o código saiu no primeiro lote");
});
test("muitos e-mails entram na fila em uma gravação só", async () => {
  const [, n] = await contarConsultas(() => comFila(() => mandarEmails(Array.from({ length: 200 }, (_, i) => ({ para: `p${i}@exemplo.com`, modelo: "senha-mudou" })))));
  assert.equal(await M.Email.count(), 200); assert(n <= 3, `usou ${n}`);
});
test("muitos avisos: poucas gravações, e um com erro não segura os outros", async () => {
  const { conta } = await novoAutonomo(); await M.Evento.destroy({ where: {} });
  const lista = Array.from({ length: 150 }, (_, i) => ({ conta: conta.id, tipo: "evento", titulo: `Aviso ${i}`, chave: `t:${i}` }));
  const [, n] = await contarConsultas(() => avisarEmTurmas(lista)); assert(n <= 6, `usou ${n}`);
  await avisarEmTurmas(lista); assert.equal(await M.Evento.count(), 150, "repetir não duplica");
  await assert.rejects(avisarEmTurmas([{ conta: "nada", tipo: "evento", titulo: "ruim" }, { conta: conta.id, tipo: "evento", titulo: "Bom", chave: "t:bom" }]));
  assert.equal(await M.Evento.count({ where: { chave: "t:bom" } }), 1);
});
test("a notificação não espera o e-mail: cada canal tem a própria fila", async () => {
  const { conta } = await novoAutonomo(); await conta.update({ preferencias: { canalCelular: true, canalEmail: true } }); await M.Evento.destroy({ where: {} }); enviados.length = 0;
  await avisarEmTurmas([{ conta: conta.id, tipo: "evento", titulo: "Aviso" }]); await distribuirTudo();
  const espera = async () => (await M.Entrega.findAll({ where: { situacao: "esperando" } })).map((e) => e.canal).sort();
  assert.deepEqual(await espera(), ["email", "push"]);
  await entregarNoAparelho(); assert.deepEqual(await espera(), ["email"]); assert.equal(enviados.length, 0);
  await entregarNoEmail(); assert.deepEqual(await espera(), []); assert.equal(enviados.length, 1);
});
test("a fila chamada no meio de uma volta faz mais uma, e só uma", async () => {
  let vezes = 0, soltar; const porta = new Promise((r) => { soltar = r; });
  const a = criarAgendador([{ grupo: "x", nome: "x", livre: true, quando: aCada(3600), fazer: async () => { vezes += 1; if (vezes === 1) await porta; } }]);
  try { const primeira = a.acordar("x"); await respiro(); const outras = [a.acordar("x"), a.acordar("x"), a.acordar("x")]; soltar(); await Promise.all([primeira, ...outras]); assert.equal(vezes, 2); assert.deepEqual(await a.acordar("nao-existe"), []); } finally { await a.parar(); }
});
test("fila de entrada: atende até o limite, segura alguns e recusa o resto na hora", async () => {
  const vez = criarVez({ juntos: 2, esperando: 1, esperaMs: 40, soltaMs: 1000 }), dentro = [], erros = [];
  const chegar = (url = "/api/v1/autonomo/base") => { const res = new EventEmitter(); vez({ originalUrl: url }, res, (e) => (e ? erros : dentro).push(e ?? res)); return res; };
  const [a] = [chegar(), chegar(), chegar(), chegar()];
  assert.equal(dentro.length, 2); assert.equal(erros.length, 1); assert.equal(erros[0].statusCode, 503); assert(erros[0].extra.espera > 0);
  chegar("/api/v1/eventos"); chegar("/api/v1/pagamentos/aviso/a/b/pix"); assert.equal(dentro.length, 4, "a tela ao vivo e o aviso do banco não entram na fila");
  a.emit("finish"); assert.equal(dentro.length, 5, "saiu um, entrou quem esperava"); a.emit("close"); assert.equal(dentro.length, 5);
  const desistiu = chegar(); desistiu.emit("close"); chegar(); await new Promise((r) => setTimeout(r, 80));
  assert.equal(erros.length, 2, "quem esperou demais recebe a recusa; quem desistiu, nada");
});
test("fotos: poucas por vez, e a que falha devolve o lugar", async () => {
  const fazer = criarFila(2); let juntas = 0, maximo = 0;
  const uma = (i) => fazer(async () => { juntas += 1; maximo = Math.max(maximo, juntas); await respiro(); juntas -= 1; if (i % 3 === 0) throw new Error("ruim"); return i; });
  const r = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => uma(i)));
  assert.equal(maximo, 2); assert.equal(r.filter((x) => x.status === "fulfilled").length, 8); assert.equal(await uma(1), 1);
});
