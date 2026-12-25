/** A migração 097 diz quem abriu cada conta de empresa. Quem não der para saber fica sem trava, na lista da equipe. 25/12/2026. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { down, up } from "../../migrations/097-vinculo-do-gestor.js";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novoGestor, subir } from "../apoio/index.js";

const { sequelize } = M, DESFAZER = new Error("desfazer");
before(subir); after(descer); beforeEach(limpar);
test("procurador e sócio vêm do cadastro de quem abriu; convidado não depende; sem cadastro, só os Responsáveis ficam por identificar", async () => {
  const abriu = (e, cnpj = e.empresa.cnpj) => M.Cadastro.create({ contaId: e.conta.id, tipo: "empresa", status: "concluido", cnpj, dados: {} });
  const [a, b, c, d] = [await novaEmpresa({ procuracao: true }), await novaEmpresa({ procuracao: false }), await novaEmpresa({ procuracao: true }), await novaEmpresa({ situacao: "encerrada" })]; await abriu(a); await abriu(b);
  const [a2, c2, c3, c4] = [await novoGestor(a.empresa, "dono"), await novoGestor(c.empresa, "gerente"), await novoGestor(c.empresa, "dono"), await novoGestor(c.empresa, "dono")]; await c4.gestor.update({ removidoEm: agora() });
  await assert.rejects(sequelize.transaction(async (transaction) => {
    const sql = (t) => sequelize.query(t, { transaction }); await down(sql); await up(sql);
    const por = new Map((await sql("SELECT id, vinculo FROM gestores"))[0].map((g) => [g.id, g.vinculo]));
    assert.deepEqual([a, a2, b, c, c2, c3, c4, d].map((x) => por.get(x.gestor.id)), ["procurador", "convidado", "socio", "", "convidado", "", "convidado", "convidado"]); throw DESFAZER;
  }), DESFAZER);
});
