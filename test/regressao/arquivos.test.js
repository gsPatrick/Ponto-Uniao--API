import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novoAutonomo, subir } from "../apoio/index.js";
import { ler } from "../../src/providers/armazenamento/index.js";
import { prepararEnvio } from "../../src/features/arquivos/arquivos.service.js";
import { FOTO, PDF } from "../apoio/anexos.js";

before(subir); after(descer); beforeEach(limpar);
/** 25/12/2026. Dois envios juntos para o mesmo lugar respondiam 200 aos dois, e o tipo de um ficava com o conteúdo do outro: a situação era lida sem trava. */
test("dois envios ao mesmo tempo para o mesmo arquivo: um só vale, com o tipo certo", async () => {
  const { n, conta } = await novoAutonomo();
  for (let i = 0; i < 6; i++) {
    const { enviarPara, id } = await prepararEnvio(conta.id, `doc:x${i}`); const rs = await Promise.all([FOTO, PDF].map((c) => n.put(enviarPara, c))); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
    const a = await M.Arquivo.findByPk(id); assert.equal((await ler(id)).subarray(0, 4).toString("latin1") === "%PDF", a.mime === "application/pdf");
  }
});
/** 25/12/2026. Se o disco falhasse ao apagar, o arquivo de quem excluiu a conta ficava guardado para sempre: só ia uma linha para o log. */
test("arquivo apagado do banco fica anotado até sair do armazenamento", async () => {
  const { conta } = await novoAutonomo(); const { id } = await prepararEnvio(conta.id, "doc:y"); await M.Arquivo.destroy({ where: { id } });
  assert.equal((await M.sequelize.query("SELECT count(*)::int AS n FROM arquivos_apagar WHERE id = :id", { replacements: { id } }))[0][0].n, 1);
});
