/** "Ajudar a melhorar o aplicativo": conta só de quem ligou, e nunca guarda de quem é. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, novaEmpresa, novaEquipe, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";
import { sequelize } from "../../src/config/database.js";
import { limpar as limparVelhos } from "../../src/features/tarefas/limpeza.service.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); await sequelize.query("DELETE FROM usos"); });
const USO = { tela: "ganhos", aparelho: "celular", instalado: true };
const linhas = async () => (await sequelize.query("SELECT * FROM usos ORDER BY area, tela"))[0];

test("desligado não conta; ligado soma, sem conta, sessão nem IP; desligar para na hora", async () => {
  const a = await novoAutonomo(), loja = await novaEmpresa();
  assert.equal((await a.n.post("/v1/app/uso", USO)).status, 204); assert.deepEqual(await linhas(), []);
  await a.n.patch("/v1/conta/preferencias", { melhorar: true }); await loja.n.patch("/v1/conta/preferencias", { melhorar: true });
  await Promise.all(Array.from({ length: 5 }, () => a.n.post("/v1/app/uso", USO)));
  await loja.n.post("/v1/app/uso", { tela: "faturas", aparelho: "computador" });
  assert.equal((await loja.n.post("/v1/app/uso", USO)).status, 204, "tela de outra área é ignorada");
  const l = await linhas(); assert.deepEqual(l.map((x) => [x.area, x.tela, x.n]), [["autonomo", "ganhos", 5], ["empresa", "faturas", 1]]);
  assert.deepEqual(Object.keys(l[0]).sort(), ["aparelho", "area", "dia", "instalado", "n", "tela"]);
  await a.n.patch("/v1/conta/preferencias", { melhorar: false }); await a.n.post("/v1/app/uso", USO); assert.equal((await linhas())[0].n, 5);
});
test("texto livre é recusado, só a equipe lê, e o que passou do prazo do painel sai", async () => {
  const a = await novoAutonomo(), e = await novaEquipe(); await a.n.patch("/v1/conta/preferencias", { melhorar: true });
  for (const ruim of [{ ...USO, tela: "marina@exemplo.com" }, { ...USO, conta: a.conta.id }, {}]) assert((await a.n.post("/v1/app/uso", ruim)).status >= 400);
  await a.n.post("/v1/app/uso", USO); assert([401, 403].includes((await a.n.get("/v1/equipe/uso")).status));
  const { corpo } = await e.n.get("/v1/equipe/uso?dias=7"); assert.deepEqual([corpo.total, corpo.telas, corpo.instalado], [1, [{ area: "autonomo", tela: "ganhos", vezes: 1 }], 1]);
  await sequelize.query("INSERT INTO usos (dia, area, tela, aparelho, instalado) VALUES (current_date - 100, 'autonomo', 'inicio', 'celular', false)");
  await limparVelhos(); assert.equal((await linhas()).length, 2); await trocarRegras({ USO_GUARDA_MESES: 3 }); await limparVelhos(); assert.equal((await linhas()).length, 1);
});
