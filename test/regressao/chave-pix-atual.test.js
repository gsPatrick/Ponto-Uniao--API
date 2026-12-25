/** 25/12/2026. Decisão do dono: o dinheiro vai para a chave de agora, mesmo trocada depois do pedido. E ninguém paga sem ver que ela mudou. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fecharRepasses } from "../../src/features/ganhos/repasse-semanal.service.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm, instante } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, subir } from "../apoio/index.js";

const D = "/v1/equipe/dinheiro/repasses";
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
async function cena() {
  const l = await novaEmpresa(), a = await novoAutonomo(), eq = await novaEquipe(); await a.conta.update({ senhaHash: await guardarSenha(SENHA) });
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -30, pessoas: [[a.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: l.conta.id, acao: "horas" }, t));
  return { a, eq, antecipar: async () => ok(await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] }), 201).id, trocar: async (chave) => ok(await a.n.put("/v1/autonomo/pix", { chave, senha: SENHA })) };
}
/** A chave que a equipe recebe para pagar é a nova; sem conferir, não marca; conferindo, marca com a nova. */
async function vaiPara({ eq }, id, chave) {
  const escondida = chave.replace(/^(..).*@/, "$1•••@"); assert.equal(ok(await eq.n.get(`${D}/${id}`)).chave, escondida, "a lista já mostra a nova, antes de alguém abrir a chave");
  const vista = ok(await eq.n.post(`${D}/${id}/chave`)); assert.equal(vista.chave, chave); assert.equal(vista.alerta.motivo, "trocada-depois-do-pedido");
  assert.equal((await eq.n.post(`${D}/${id}/feito`)).corpo.error, "conferir-chave"); ok(await eq.n.post(`${D}/${id}/feito`, { conferido: vista.alerta.trocadaEm }));
  const r = await M.Repasse.findByPk(id); assert.deepEqual([r.situacao, r.chaveMascarada], ["pago", escondida]);
}
test("antecipação: a chave trocada depois do pedido é a que recebe", async () => {
  const c = await cena(), id = await c.antecipar(); await c.trocar("nova@exemplo.com"); await vaiPara(c, id, "nova@exemplo.com");
});
test("Pix da semana: a chave trocada depois de fechar é a que recebe", async () => {
  const c = await cena(); adiantar(instante(proximoRepasse(diaEm(agora())), 720) - agora()); await fecharRepasses(); const { id } = await M.Repasse.findOne();
  await M.sequelize.query("UPDATE repasses SET criado_em = :em", { replacements: { em: new Date(agora() - 6e4) } }); // o banco grava a hora da máquina, e o teste está no dia do repasse
  await c.trocar("nova@exemplo.com"); await vaiPara(c, id, "nova@exemplo.com");
});
test("reenvio: vai para a chave de agora, também se ela mudar de novo depois de reenviar", async () => {
  const c = await cena(), id = await c.antecipar(); ok(await c.eq.n.post(`${D}/${id}/devolvido`, { motivo: "Chave não encontrada" })); await c.trocar("nova@exemplo.com");
  ok(await c.eq.n.post(`${D}/${id}/reenviar`)); assert.equal(ok(await c.eq.n.post(`${D}/${id}/chave`)).chave, "nova@exemplo.com"); await c.trocar("terceira@exemplo.com"); await vaiPara(c, id, "terceira@exemplo.com");
});
