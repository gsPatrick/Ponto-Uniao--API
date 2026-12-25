/**
 * 25/12/2026. Publicar trava a unidade e, ao gravar a missão, o banco segura a linha da empresa (chave estrangeira). Quem trava a empresa
 * inteira e depois precisa da unidade espera por quem espera por ele: o banco derruba um dos dois, e a loja ou a equipe recebe erro interno.
 * Causa: `lock: true` na empresa. `LOCK.NO_KEY_UPDATE` faz a mesma fila entre quem muda a empresa e deixa a chave estrangeira passar.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { confirmarRecarga } from "../../src/features/saldo/recarga-conferir.service.js";
import { adicionarSaldo, corrigirSaldo } from "../../src/features/saldo/saldo-equipe.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const { sequelize } = M;
/** Espera a outra ação parar na fila do banco, em vez de esperar um tempo. */
async function naFila() {
  for (const fim = Date.now() + 10_000; Date.now() < fim;) {
    const [[{ n }]] = await sequelize.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
    if (n) return;
    await new Promise((r) => { setTimeout(r, 10); });
  }
  throw new Error("a ação não chegou a esperar pela unidade");
}
/** O mesmo caminho de publicar: a unidade primeiro, a empresa depois, pela chave estrangeira. */
async function enquantoPublica(loja, acao) {
  const [empresa, unidade] = [loja.empresa.id, loja.unidades[0].id]; let outra;
  const publicar = sequelize.transaction(async (transaction) => {
    await M.Unidade.findByPk(unidade, { lock: true, transaction });
    outra = acao().then(() => "deu certo", (e) => `falhou: ${e.message}`);
    await naFila();
    await sequelize.query("SELECT 1 FROM empresas WHERE id = :empresa FOR KEY SHARE", { replacements: { empresa }, transaction });
  }).then(() => "deu certo", (e) => `falhou: ${e.message}`);
  const publicou = await publicar;
  assert.deepEqual({ publicou, outra: await outra }, { publicou: "deu certo", outra: "deu certo" });
}
test("a equipe confirma a recarga enquanto a loja publica: os dois dão certo", async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe(), { id } = (await loja.n.post("/v1/empresa/saldo/recargas", { unit: loja.unidades[0].id, value: 200 })).corpo;
  await enquantoPublica(loja, () => confirmarRecarga(eq.conta, id));
});
test("a equipe adiciona saldo enquanto a loja publica: os dois dão certo", async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe();
  await enquantoPublica(loja, () => adicionarSaldo(eq.conta, { unidadeId: loja.unidades[0].id, valor: 100, motivo: "Acerto" }, "a"));
});
test("a equipe corrige o saldo enquanto a loja publica: os dois dão certo", async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe(), m = await adicionarSaldo(eq.conta, { unidadeId: loja.unidades[0].id, valor: 100, motivo: "Acerto" }, "a");
  await enquantoPublica(loja, () => corrigirSaldo(eq.conta, m.id, { motivo: "Engano" }, "c"));
});
