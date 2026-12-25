/** Regras versionadas nas missões da empresa: o que nasceu na X continua na X, e o novo, da mesma empresa, já nasce na Y. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regrasAgora } from "../../../src/features/regras/regras.service.js";
import { lancar, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa as criarEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", HORA = 36e5;
const daqui = (n) => somarDias(diaEm(agora()), n);
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [daqui(3)], start: 8, hours: 4, seats: 2, ...extra });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo));
/** Empresa que paga antes, com este saldo em cada unidade. */
const novaEmpresa = async ({ saldo = 1e8, ...campos } = {}) => {
  const e = await criarEmpresa({ modo: "saldo", ...campos });
  for (const u of saldo ? e.unidades : []) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: saldo, texto: "Pix", chave: randomUUID() }, t));
  return e;
};
/** Publica outra versão das regras, como o painel faria. */
const novaRegra = async (mudar) => trocarRegras(mudar((await regrasAgora()).valores));

test("regras: missão publicada na X segue a X; a seguinte, da mesma empresa, segue a Y", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, [a, b] = [await novoAutonomo(), await novoAutonomo()];
  const { ids: [velha] } = ok(await e.n.post(BASE, pedido(u, { days: [daqui(8)], seats: 2 })), 201);
  const vista = ok(await e.n.post(`${BASE}/previa`, pedido(u)));
  const y = await novaRegra((v) => ({ TAXA_MISSAO_PCT: 20, RESERVA_DIAS: 10, EXTRA_MAX_H: 4, ENTRADA_ANTES_MIN: 90, TOLERANCIA_MIN: 40, VAGAS_MAX: 3, FUNCOES: v.FUNCOES.map((f) => (f.id === "caixa" ? { ...f, centavos: 3000 } : f)) }));
  // A tela mostrou a X: nada é cobrado sem a pessoa ver a conta nova.
  const r = await e.n.post(BASE, pedido(u, { total: vista.total, ruleVersion: vista.ruleVersion }));
  nega(r, 409, "regra-mudou"); assert.deepEqual([r.corpo.ruleVersion, r.corpo.people, r.corpo.fee, r.corpo.total, r.corpo.rate, r.corpo.bookAhead], [y, 240, 48, 288, 30, 10]);
  assert.equal(await M.Missao.count(), 1);
  const { ids: [nova] } = ok(await e.n.post(BASE, pedido(u, { days: [daqui(8)], start: 14, total: r.corpo.total, ruleVersion: y })), 201);
  const [mx, my] = [ok(await e.n.get(`${BASE}/${velha}`)), ok(await e.n.get(`${BASE}/${nova}`))];
  assert.deepEqual([mx.ruleVersion, mx.taxa, mx.rate, mx.opensOn, mx.rules.EXTRA_MAX], [vista.ruleVersion, 10, 20, daqui(3), 2]);
  assert.deepEqual([my.ruleVersion, my.taxa, my.rate, my.opensOn, my.rules.EXTRA_MAX], [y, 20, 30, daqui(-2), 4]);
  // Lugar a mais na antiga: preço, taxa e limite dela.
  const antes = await saldoDe(u.id); ok(await e.n.patch(`${BASE}/${velha}`, { seats: 5 })); assert.equal(await saldoDe(u.id), antes - 3 * 8800);
  nega(await e.n.patch(`${BASE}/${nova}`, { seats: 4 }), 422, "vagas");
  nega(await e.n.post(BASE, pedido(u, { seats: 4 })), 400, "dado-invalido");
  // Entrada liberada pela loja, 60 minutos antes: só na nova. Hora extra de 3 horas: só na nova.
  for (const [id, entra, pessoa] of [[velha, false, a], [nova, true, b]]) {
    const m = await M.Missao.findByPk(id), p = `${BASE}/${id}/pessoas/${pessoa.conta.id}`;
    await m.update({ inicioEm: new Date(agora().getTime() + 60 * 6e4), fimEm: new Date(agora().getTime() + 300 * 6e4) });
    const parte = await M.Participacao.create({ missaoId: id, contaId: pessoa.conta.id, situacao: "confirmada" });
    const entrada = await e.n.post(`${p}/entrada`);
    if (entra) ok(entrada); else nega(entrada, 422, "fora-da-hora");
    await parte.update({ situacao: "presente", entradaEm: agora() });
    await m.update({ inicioEm: new Date(agora().getTime() - 60 * 6e4), fimEm: new Date(agora().getTime() + 180 * 6e4) });
    const extra = await e.n.post(`${p}/extra`, { hours: 3 });
    if (entra) ok(extra); else { nega(extra, 422, "extra-demais"); ok(await e.n.post(`${p}/extra`, { hours: 2 })); }
  }
});
test("regras: a tolerância é a da missão, e a falta segue a versão da reserva", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, [a, b] = [await novoAutonomo(), await novoAutonomo()];
  const cedo = async (x) => { const m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -5, pessoas: [[x.conta, "finalizada", { entradaEm: new Date(agora().getTime() - 5 * HORA), saidaEm: new Date(agora().getTime() - 1.5 * HORA) }]] }); return m; };
  const mx = await cedo(a), falta1 = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -1, pessoas: [[a.conta, "confirmada"]] });
  const y = await novaRegra(() => ({ TOLERANCIA_MIN: 40, SUSPENSAO_DIAS: [5, 9] }));
  const my = await cedo(b), falta2 = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -1, pessoas: [[b.conta, "confirmada"]] });
  assert.equal(my.regraVersao ?? (await M.Missao.findByPk(my.id)).regraVersao, y);
  ok(await e.n.post(`${BASE}/${mx.id}/pessoas/${a.conta.id}/horas/confirmar`)); ok(await e.n.post(`${BASE}/${my.id}/pessoas/${b.conta.id}/horas/confirmar`));
  const valor = async (m) => (await M.Participacao.findOne({ where: { missaoId: m.id } })).valorCentavos;
  assert.deepEqual([await valor(mx), await valor(my)], [7000, 8000]);
  ok(await e.n.post(`${BASE}/${falta1.id}/pessoas/${a.conta.id}/falta`)); ok(await e.n.post(`${BASE}/${falta2.id}/pessoas/${b.conta.id}/falta`));
  const horas = async (x) => { const s = await M.Suspensao.findOne({ where: { contaId: x.conta.id } }); return Math.round((s.fimEm - s.inicioEm) / HORA); };
  assert.deepEqual([await horas(a), await horas(b)], [24, 120]);
});
