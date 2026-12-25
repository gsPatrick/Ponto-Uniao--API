/** Toda ação de dinheiro e toda troca de regra dizem quem fez, em quê e de onde. E a chave Pix nunca aparece inteira no registro. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";
import { agora } from "../../src/utils/relogio.js";

before(subir); after(descer); beforeEach(limpar);
const URL = "/v1/equipe/dinheiro", MOTIVO = "Motivo escrito para o teste.";
const pix = (conta, extra) => M.Repasse.create({ contaId: conta.id, dia: "2026-12-25", tipo: "semanal", centavos: 8000, taxaCentavos: 0, situacao: "enviando", motivo: "", idExterno: `pix-${Math.random()}`, chaveMascarada: "•••", ...extra });
const recarga = (l, centavos) => M.Cobranca.create({ empresaId: l.empresa.id, unidadeId: l.unidades[0].id, metodo: "pix", centavos, codigo: "", situacao: "aberta", idExterno: `cob-${centavos}`, venceEm: new Date(agora().getTime() + 864e5), pedidaPorNome: "Rui", informadaEm: agora(), informadaPor: "Rui" });

test("cada ação de dinheiro deixa um registro com quem fez e o alvo", async () => {
  const l = await novaEmpresa({ modo: "saldo" }), a = await novoAutonomo(), { n, conta } = await novaEquipe(), ch = (k) => ({ "idempotency-key": `auditoria-${k}` });
  const [r1, r2, p1, p2, p3] = [await recarga(l, 5000), await recarga(l, 6000), await pix(a.conta), await pix(a.conta, { dia: "2026-12-18" }), await pix(a.conta, { dia: "2026-12-11" })];
  const saldo = await n.post(`${URL}/unidades/${l.unidades[0].id}/saldo`, { valor: 90, motivo: MOTIVO }, ch("a"));
  const acoes = [
    ["saldo.adicionar", async () => saldo], ["saldo.corrigir", () => n.post(`${URL}/movimentos/${saldo.corpo.id}/corrigir`, { valor: 10, motivo: MOTIVO }, ch("b"))],
    ["recarga.confirmar", () => n.post(`${URL}/recargas/${r1.id}/confirmar`, {})], ["recarga.recusar", () => n.post(`${URL}/recargas/${r2.id}/recusar`, { motivo: MOTIVO })],
    ["pix.ver-chave", () => n.post(`${URL}/repasses/${p1.id}/chave`)], ["pix.feito", () => n.post(`${URL}/repasses/${p1.id}/feito`)], ["pix.devolvido", () => n.post(`${URL}/repasses/${p2.id}/devolvido`, { motivo: MOTIVO })],
    ["pix.feito", () => n.post(`${URL}/repasses/feitos`, { ids: [p3.id] })], ["pix.planilha", () => n.get(`${URL}/repasses.csv?situacao=todas`)],
  ];
  for (const [acao, fazer] of acoes) {
    const r = await fazer(); assert.ok(r.status < 300, `${acao}: ${r.status} ${JSON.stringify(r.corpo)}`);
    const log = await M.Auditoria.findOne({ where: { acao }, order: [["em", "DESC"]] }); assert.ok(log, `${acao} sem registro`); assert.equal(log.contaId, conta.id, acao); assert.ok(log.alvo, acao);
  }
  assert.ok(!JSON.stringify(await M.Auditoria.findAll()).includes("52998224725"), "a chave inteira não pode ficar no registro");
});
test("trocar uma regra guarda antes, depois, quem, motivo e versão", async () => {
  const { n, conta } = await novaEquipe(), { corpo } = await n.get("/v1/equipe/regras");
  const r = await n.post("/v1/equipe/regras", { base: corpo.versao, valores: { TAXA_MISSAO_PCT: 12 }, motivo: MOTIVO }); assert.ok(r.status < 300, JSON.stringify(r.corpo));
  const v = await M.RegraVersao.findOne({ order: [["versao", "DESC"]] }); assert.equal(v.versao, corpo.versao + 1); assert.ok(JSON.stringify(v).includes(conta.id)); assert.ok(JSON.stringify(v).includes(MOTIVO));
  assert.match(JSON.stringify(v.mudou ?? v), /TAXA_MISSAO_PCT/); assert.ok(await M.Auditoria.count({ where: { contaId: conta.id } }) >= 1);
});
