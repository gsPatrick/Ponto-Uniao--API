/** Os avisos de fatura e de bloqueio da empresa saem com o texto que a equipe escreveu, e não desligam. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { AVISOS } from "../../../src/config/conteudo/avisos.js";
import { avisarVencimentos, bloquearAtrasadas } from "../../../src/features/faturas/bloqueio.service.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const DELES = ["fatura-fechou", "fatura-perto", "fatura-hoje", "fatura-venceu", "bloqueio-divida", "fatura-paga", "bloqueio-equipe", "conta-liberada"];
const trocar = (n, novos) => trocarConteudo(n, "avisos", (v) => ({ ...v, ...Object.fromEntries(Object.entries(novos).map(([id, x]) => [id, { ...v[id], ...x }])) }));
const doModelo = (modelo) => M.Evento.findOne({ where: { modelo }, order: [["em", "DESC"]] });
const comFatura = async (vencimento) => {
  const loja = await novaEmpresa({ modo: "fatura" });
  await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2026-10", fechadaEm: agora(), totalCentavos: 1000, taxaCentavos: 0, vencimento, situacao: "aberta" }); return loja;
};
test("a troca vale para o próximo aviso, e o que já saiu fica como nasceu", async () => {
  const { n } = await novaEquipe(), hoje = diaEm(agora()); await comFatura(somarDias(hoje, 1)); await avisarVencimentos();
  const antes = await doModelo("fatura-perto"); assert.deepEqual([antes.titulo, antes.texto, antes.tipo], ["Fatura perto de vencer", "Outubro de 2026. Toque para ver e pagar.", "fatura"]);
  assert.equal((await trocar(n, { "fatura-perto": { titulo: "Lembrete da fatura" }, "fatura-hoje": { titulo: "É hoje", texto: "A de {mes} vence hoje." } })).status, 200);
  await comFatura(hoje); await avisarVencimentos(); const depois = await doModelo("fatura-hoje");
  assert.deepEqual([depois.titulo, depois.texto], ["É hoje", "A de Outubro de 2026 vence hoje."]); assert.equal((await doModelo("fatura-perto")).titulo, "Fatura perto de vencer");
});
test("bloqueio por dívida, bloqueio da equipe e liberação usam o texto do painel", async () => {
  const { n } = await novaEquipe(); assert.equal((await trocar(n, { "bloqueio-divida": { titulo: "Pague para publicar" }, "bloqueio-equipe": { titulo: "Conta parada" }, "conta-liberada": { titulo: "Pode publicar" } })).status, 200);
  await comFatura(somarDias(diaEm(agora()), -60)); await bloquearAtrasadas(); assert.equal((await doModelo("bloqueio-divida")).titulo, "Pague para publicar");
  const { empresa } = await novaEmpresa(), rota = `/v1/equipe/dinheiro/empresas/${empresa.id}/bloqueio`;
  assert.equal((await n.post(rota, { bloquear: true, motivo: "Endereço em análise" })).status, 200); const e = await doModelo("bloqueio-equipe"); assert.equal(e.titulo, "Conta parada"); assert.match(e.texto, /Motivo: Endereço em análise\./);
  assert.equal((await n.post(rota, { bloquear: false, motivo: "Endereço conferido" })).status, 200); assert.equal((await doModelo("conta-liberada")).titulo, "Pode publicar");
});
test("nenhum desliga, e sem o mês o texto é recusado", async () => {
  const { n } = await novaEquipe(); for (const id of DELES) assert.ok(AVISOS[id].fixo, id);
  assert.equal((await trocar(n, { "fatura-venceu": { sino: false } })).status, 400); assert.equal((await trocar(n, { "fatura-venceu": { texto: "Pague a fatura." } })).status, 400);
});
