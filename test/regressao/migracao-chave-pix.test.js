/** 25/12/2026. Quem já tinha trocado a chave antes desta versão também precisa aparecer com alerta: a troca vem da auditoria. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { down, up } from "../../migrations/100-troca-da-chave-pix.js";
import { descer, limpar, modelos as M, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
test("a migração traz a última troca de cada pessoa, ignora a primeira chave e desfaz sem sobra", async () => {
  const [a, b, c, d] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], log = (x, acao, de, em) => M.Auditoria.create({ contaId: x.conta.id, acao, alvo: x.conta.id, detalhe: { de, para: "no•••@x.com", tipo: "email" }, em: new Date(em) });
  await log(a, "pix.trocar", "•••1111", "2026-12-01T10:00:00Z"); await log(a, "pix.trocar.equipe", "•••2222", "2026-12-20T10:00:00Z"); await log(b, "pix.trocar", "•••3333", "2026-12-10T10:00:00Z"); await log(c, "pix.trocar", "", "2026-12-10T10:00:00Z");
  await M.sequelize.transaction(async (transaction) => { const sql = (q) => M.sequelize.query(q, { transaction }); await down(sql); await up(sql); });
  const ver = async (x) => { await x.autonomo.reload(); return [x.autonomo.pixTrocadoEm?.toISOString() ?? null, x.autonomo.pixTrocadoPor, x.autonomo.pixAnterior]; };
  assert.deepEqual([await ver(a), await ver(b), await ver(c), await ver(d)], [["2026-12-20T10:00:00.000Z", "equipe", "•••2222"], ["2026-12-10T10:00:00.000Z", "pessoa", "•••3333"], [null, null, null], [null, null, null]]);
});
