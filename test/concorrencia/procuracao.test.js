/** A procuração deixa de valer enquanto o procurador publica ou aumenta lugares: ou saiu antes da resposta, ou não sai. Nunca depois dela. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { confirmar } from "../../src/features/documentos/documentos-enviar.service.js";
import { decidirDocumento } from "../../src/features/equipe-apoio/equipe-documentos.service.js";
import { lancar } from "../../src/features/saldo/saldo-lancar.service.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoGestor, SENHA, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", P = "procuracao", pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const pedido = (u, start) => ({ roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start, hours: 1, seats: 2 });
async function cena() {
  const e = await novaEmpresa({ unidades: ["Centro", "Norte"] }), eq = await novaEquipe(); await e.gestor.update({ vinculo: "procurador" }); await M.Arquivo.create({ contaId: e.conta.id, papel: P, mime: "image/jpeg", tamanho: 9, situacao: "pronto" });
  for (const u of e.unidades) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e8, texto: "Pix", chave: `s:${u.id}` }, t));
  return { ...e, eq, m: await novaMissao({ empresa: e.empresa, unidade: e.unidades[1] }) };
}
const pedirOutra = (c) => c.eq.n.post(`/v1/equipe/contas/${c.conta.id}/documentos`, { documento: P, motivo: "A que temos venceu." });
/** Sem tempo fixo: conferir a senha demora mais em máquina ocupada, e o teste passava sem haver trava nenhuma. */
const alguemEsperando = async () => (await M.sequelize.query("SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))[0].length > 0;
/** Segura as unidades como quem publica, e conta em que ordem cada lado grava. */
const segurando = async (c, fazer) => { const ordem = []; const t = await M.sequelize.transaction(); await M.Unidade.findAll({ where: { empresaId: c.empresa.id }, order: ["id"], lock: true, transaction: t }); const f = fazer().then((r) => { ordem.push("equipe"); return r; }); while (!ordem.length && !(await alguemEsperando())) await pausa(20); ordem.push("publicou"); await t.commit(); return [await f, ordem]; };

test("pedir outra, recusar ou trocar a procuração espera quem está publicando ou aumentando lugares", async () => {
  const c = await cena(); let [r, ordem] = await segurando(c, () => pedirOutra(c)); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.deepEqual(ordem, ["publicou", "equipe"]);
  const a = await M.Arquivo.create({ contaId: c.conta.id, papel: `doc:${P}`, mime: "image/jpeg", tamanho: 9, situacao: "pronto" }), d = await M.Documento.findOne(); await d.update({ situacao: "analise", arquivoId: a.id, enviadoEm: agora() });
  [r, ordem] = await segurando(c, () => decidirDocumento(c.eq.conta, d.id, { decisao: "recusar", recusa: "ilegivel" }, "")); assert.equal(r.state, "falta"); assert.deepEqual(ordem, ["publicou", "equipe"]);
  await d.reload(); await d.update({ situacao: "ok", pedido: false, aprovadoEm: agora() }); const nova = await M.Arquivo.create({ contaId: c.conta.id, papel: `doc:${P}`, mime: "image/jpeg", tamanho: 9, situacao: "trocado" }); await a.update({ situacao: "trocado" }); await nova.update({ situacao: "pronto" });
  [r, ordem] = await segurando(c, () => confirmar({ conta: c.conta, gestor: c.gestor, ip: "" }, P, nova.id, true)); assert.equal(r.state, "analise"); assert.deepEqual(ordem, ["publicou", "equipe"]);
});
test("pedir outra no meio de várias publicações e de mais lugares: sem trava cruzada, e nada sai depois", async () => {
  for (let volta = 0; volta < 6; volta++) {
    await limpar(); const c = await cena();
    const [r, mais, ...rs] = await Promise.all([pedirOutra(c), c.n.patch(`${BASE}/${c.m.id}`, { seats: 6 }), ...Array.from({ length: 8 }, (_, i) => c.n.post(BASE, pedido(c.unidades[i % 2], i + 6)))]);
    assert.equal(r.status, 200, JSON.stringify(r.corpo)); for (const x of [mais, ...rs]) assert.ok(x.status < 300 || x.corpo.error === "sem-procuracao", JSON.stringify(x.corpo));
    const { atualizadoEm } = await M.Documento.findOne(), feitas = await M.Missao.findAll({ where: { empresaId: c.empresa.id } }); assert.equal(feitas.length, 1 + rs.filter((x) => x.status === 201).length); assert.ok(atualizadoEm);
    assert.equal((await c.n.post(BASE, pedido(c.unidades[0], 20))).corpo.error, "sem-procuracao"); assert.equal((await c.n.patch(`${BASE}/${c.m.id}`, { seats: 9 })).corpo.error, "sem-procuracao");
  }
});
test("o sócio que sai, ou o contrato que deixa de valer, espera o convidado que está publicando", async () => {
  const c = await cena(), socio = await novoGestor(c.empresa, "dono"); await socio.gestor.update({ vinculo: "socio" }); await M.Arquivo.create({ contaId: c.conta.id, papel: "contrato", mime: "image/jpeg", tamanho: 9, situacao: "pronto" }); await c.conta.update({ senhaHash: await guardarSenha(SENHA) });
  let [r, ordem] = await segurando(c, () => c.eq.n.post(`/v1/equipe/contas/${c.conta.id}/documentos`, { documento: "Contrato social", motivo: "A versão é antiga." })); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.deepEqual(ordem, ["publicou", "equipe"]);
  [r, ordem] = await segurando(c, () => c.n.delete(`/v1/empresa/gestores/${socio.gestor.id}`, { senha: SENHA })); assert.equal(r.status, 204, JSON.stringify(r.corpo)); assert.deepEqual(ordem, ["publicou", "equipe"]);
});
