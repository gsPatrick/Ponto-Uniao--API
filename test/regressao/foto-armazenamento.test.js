import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { CHAVES, criarS3Falso } from "../apoio/s3-falso.js";

const s3 = await criarS3Falso();
Object.assign(process.env, CHAVES, { NODE_ENV: "test", ARQUIVOS_MODO: "r2", R2_ENDPOINT: s3.endereco, LOG_NIVEL: "silent" });
const { descer, limpar, modelos: M, novoAutonomo, subir } = await import("../apoio/index.js");
const { FOTO } = await import("../apoio/anexos.js");

before(async () => { await subir(); await limpar(); }); after(async () => { await descer(); await s3.fechar(); });
/** 25/12/2026. A foto subia dentro da transação: com o armazenamento lento, cada envio prendia uma conexão do banco e a conta da pessoa. */
test("com o armazenamento lento, o envio da foto não prende o banco", async () => {
  const p = await novoAutonomo(); s3.zerar(); s3.falhar("lento", 5);
  const envio = p.n.put("/v1/conta/foto", FOTO);
  while (s3.pedidos.length < 5) await new Promise((r) => { setTimeout(r, 20); });
  const [[{ n }]] = await M.sequelize.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state = 'idle in transaction'");
  assert.equal(n, 0); assert.equal((await envio).status, 200);
});
