/** A pessoa troca a chave no mesmo instante em que a equipe marca o Pix como feito. As duas ações entram na mesma fila: a da pessoa. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { guardarSenha } from "../../src/utils/cripto.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, SENHA, subir } from "../apoio/index.js";

const D = "/v1/equipe/dinheiro/repasses", VELHA = "•••4725", NOVA = "no•••@exemplo.com";
before(subir); after(descer); beforeEach(limpar);
const pix = (a, i = 0) => M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: "2026-12-25", centavos: 8000, taxaCentavos: 0, situacao: "enviando", chaveMascarada: VELHA, idExterno: `pix-${i}-1` });
const pessoa = async () => { const a = await novoAutonomo(); await a.conta.update({ senhaHash: await guardarSenha(SENHA) }); return a; };
const trocar = (a, chave = "nova@exemplo.com") => a.n.put("/v1/autonomo/pix", { chave, senha: SENHA });

/** Segura a fila da pessoa, põe as ações nela uma a uma, na ordem dada, e solta. Assim a ordem é certa, sem contar tempo. */
async function emFila(a, acoes) {
  const t = await M.sequelize.transaction(), respostas = []; let prontas = 0;
  try {
    await M.Autonomo.findByPk(a.conta.id, { lock: true, transaction: t });
    for (const [i, acao] of acoes.entries()) {
      respostas.push(acao().then((r) => { prontas++; return r; }));
      for (let fila = 0; fila <= i;) { assert.equal(prontas, 0, "a ação tem de esperar a fila da pessoa"); [[{ fila }]] = await M.sequelize.query("SELECT count(*)::int AS fila FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"); }
    }
  } finally { await t.commit(); }
  return Promise.all(respostas);
}
test("a troca chega primeiro: o feito espera, vê a chave nova e recusa com a situação dela", async () => {
  const a = await pessoa(), eq = await novaEquipe(), p = await pix(a), [troca, r] = await emFila(a, [() => trocar(a), () => eq.n.post(`${D}/${p.id}/feito`)]);
  assert.deepEqual([troca.status, r.status, r.corpo.error, r.corpo.chave, r.corpo.alerta.anterior], [200, 409, "conferir-chave", NOVA, VELHA]); assert.equal((await p.reload()).situacao, "enviando");
});
test("o feito chega primeiro: paga com a chave que valia, e a troca não mexe no que já saiu", async () => {
  const a = await pessoa(), eq = await novaEquipe(), p = await pix(a), [r, troca] = await emFila(a, [() => eq.n.post(`${D}/${p.id}/feito`), () => trocar(a)]);
  assert.deepEqual([r.status, troca.status], [200, 200]); await p.reload(); assert.deepEqual([p.situacao, p.chaveMascarada], ["pago", VELHA]);
});
test("a equipe conferiu uma troca, e outra chega antes do feito, sozinho ou em lote: recusa com a situação nova", async () => {
  const eq = await novaEquipe();
  for (const emLote of [false, true]) {
    const a = await pessoa(), p = await pix(a, Number(emLote)); await trocar(a); const { alerta } = (await eq.n.get(`${D}/${p.id}`)).corpo, conferido = alerta.trocadaEm;
    const [, r] = await emFila(a, [() => trocar(a, "outra@exemplo.com"), () => (emLote ? eq.n.post(`${D}/feitos`, { ids: [p.id], conferidos: [{ id: p.id, conferido }] }) : eq.n.post(`${D}/${p.id}/feito`, { conferido }))]);
    const f = emLote ? r.corpo.falhas[0] : r.corpo; assert.deepEqual([f.error, f.chave, f.alerta.anterior], ["chave-trocada", "ou•••@exemplo.com", NOVA]); assert.equal((await p.reload()).situacao, "enviando");
  }
});
test("vinte pessoas trocando enquanto a equipe marca, sem ordem certa: nenhum Pix sai para a chave nova sem conferência", async () => {
  const eq = await novaEquipe(), gente = []; for (let i = 0; i < 20; i++) { const a = await pessoa(); gente.push({ a, p: await pix(a, i) }); }
  const rs = await Promise.all(gente.map(async ({ a, p }) => { const [x, y] = await Promise.all([eq.n.post(`${D}/${p.id}/feito`), trocar(a)]); assert.equal(y.status, 200); return x; }));
  for (const [i, { p }] of gente.entries()) {
    await p.reload();
    if (rs[i].status === 200) assert.deepEqual([p.situacao, p.chaveMascarada], ["pago", VELHA]);
    else assert.deepEqual([rs[i].corpo.error, p.situacao, p.chaveMascarada], ["conferir-chave", "enviando", NOVA]);
  }
});
