/** O aviso de empresa bloqueada mandava para "Faturas" mesmo quando a tela da empresa se chama Saldo. Agora é o mesmo texto que a tela dela mostra. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);

const avisoDe = async (loja) => {
  const r = await (await novaEquipe()).n.post(`/v1/equipe/dinheiro/empresas/${loja.empresa.id}/bloqueio`, { bloquear: true, motivo: "Pagamento em atraso há dez dias" });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return (await M.Evento.findOne({ where: { titulo: "Publicar está bloqueado" } })).texto;
};
test("sem fatura vencida, o aviso diz o motivo da equipe e manda ao suporte, nunca a Faturas", async () => {
  const texto = await avisoDe(await novaEmpresa());
  assert.match(texto, /Motivo: Pagamento em atraso há dez dias\./); assert.match(texto, /fale com o suporte/); assert.doesNotMatch(texto, /fatura/i);
});
test("com fatura vencida, o bloqueio da equipe não promete que pagar libera, e cita a fatura à parte", async () => {
  const loja = await novaEmpresa({ modo: "fatura" });
  await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2026-10", fechadaEm: new Date(), totalCentavos: 1000, taxaCentavos: 0, vencimento: "2026-11-10", situacao: "aberta" });
  const texto = await avisoDe(loja); assert.match(texto, /fale com o suporte\. Também há fatura vencida em aberto\.$/); assert.doesNotMatch(texto, /pague/i);
});
