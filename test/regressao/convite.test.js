/** Erros do convite de gestor que não podem voltar. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const DIA = 864e5, G = "/v1/empresa/gestores";
// 25/12/2026: a equipe trocava o prazo do convite e o convite novo continuava com 7 dias. Causa: as três ações não liam a regra da transação.
test("o convite usa o prazo da regra na hora do envio, e o que já existe mantém o dele", async () => {
  const loja = await novaEmpresa(), dias = async (id) => Math.round((new Date((await M.Gestor.findByPk(id)).conviteVenceEm) - agora()) / DIA);
  const convidar = async (n) => (await loja.n.post(G, { nome: "Ana Prado", email: `g${n}@exemplo.com`, papel: "gerente", unidade: "" })).corpo.id;
  const [velho, reenviado, trocado] = [await convidar(1), await convidar(2), await convidar(3)]; await trocarRegras({ CONVITE_DIAS: 3 });
  const novo = await convidar(4); await loja.n.post(`${G}/${reenviado}/convite`); await loja.n.patch(`${G}/${trocado}`, { email: "outro@exemplo.com" });
  assert.deepEqual([await dias(velho), await dias(novo), await dias(reenviado), await dias(trocado)], [7, 3, 3, 3]);
});
