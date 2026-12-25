/** O papel dono: nasce no servidor, passa de um para outro com senha, e nunca fica sem ninguém. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { gravarDono } from "../../src/features/equipe-donos/equipe-donos.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { sequelize } from "../../src/models/index.js";
import { SENHA, descer, limpar, modelos as M, novaEquipe as semSenha, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const URL = "/v1/equipe/donos", hash = await guardarSenha(SENHA), novaEquipe = async (o) => { const e = await semSenha(o); await e.conta.update({ senhaHash: hash }); return e; }, donos = () => M.Conta.count({ where: { donoEquipe: true } });

test("o primeiro nasce no servidor: antes dele ninguém entra, e autônomo nunca vira dono", async () => {
  const { conta, n } = await novaEquipe(); assert.equal((await n.get(URL)).corpo.error, "so-o-dono");
  assert.equal((await n.put(`${URL}/${conta.id}`, { dono: true, senha: SENHA })).status, 403); assert.equal(await donos(), 0);
  assert.equal((await gravarDono({ email: conta.email }, true)).id, conta.id); assert.equal(await gravarDono({ email: conta.email }, true), null);
  assert.equal((await n.get(URL)).corpo.contas[0].dono, true); assert.equal((await M.Auditoria.findOne({ where: { acao: "equipe.dono.dar" } })).detalhe.origem, "servidor");
  const a = await novoAutonomo(); await assert.rejects(gravarDono({ email: a.conta.email }, true), (e) => e.statusCode === 404); await assert.rejects(a.conta.update({ donoEquipe: true }));
});
test("dar e tirar pede senha, avisa os donos e vale na hora", async () => {
  const um = await novaEquipe({ dono: true }), dois = await novaEquipe(), u = `${URL}/${dois.conta.id}`;
  assert.equal((await um.n.put(u, { dono: true, senha: "errada-demais" })).corpo.error, "senha-incorreta"); assert.equal((await um.n.put(u, { dono: true, senha: SENHA })).status, 200); assert.equal((await dois.n.get(URL)).status, 200);
  assert(enviados.some((e) => JSON.stringify(e).includes(dois.conta.email))); assert.equal((await um.n.put(u, { dono: false, senha: SENHA })).status, 200); assert.equal((await dois.n.get(URL)).status, 403);
  assert.deepEqual((await M.Auditoria.findAll({ where: { alvo: dois.conta.id }, order: [["id", "ASC"]] })).map((a) => [a.acao, a.contaId]), [["equipe.dono.dar", um.conta.id], ["equipe.dono.tirar", um.conta.id]]);
});
test("o último não sai, nem desativado, nem apagado, nem quando dois se tiram juntos", async () => {
  const um = await novaEquipe({ dono: true }), sair = (q, id) => q.n.put(`${URL}/${id}`, { dono: false, senha: SENHA }); assert.equal((await sair(um, um.conta.id)).corpo.error, "ultimo-dono");
  for (const sql of ["UPDATE contas SET situacao = 'desativada'", "UPDATE contas SET excluida_em = now()", "UPDATE contas SET dono_equipe = false", "DELETE FROM contas"]) await assert.rejects(sequelize.query(`${sql} WHERE id = '${um.conta.id}'`), /ultimo-dono/, sql);
  for (let i = 0; i < 5; i++) {
    const dois = await novaEquipe({ dono: true }), tres = await novaEquipe({ dono: true }); await sequelize.query("UPDATE contas SET dono_equipe = (id IN (:ids)) WHERE tipo = 'equipe'", { replacements: { ids: [dois.conta.id, tres.conta.id] } });
    const rs = await Promise.all([sair(dois, dois.conta.id), sair(tres, tres.conta.id)]); assert.deepEqual(rs.map((r) => r.status).toSorted(), [200, 422]); assert.equal(await donos(), 1);
  }
});
