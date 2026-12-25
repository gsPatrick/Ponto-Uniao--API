/** O texto da conta bloqueada muda no painel, e quem já estava bloqueado continua lendo o do dia em que foi. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { bloquearAtrasadas } from "../../../src/features/faturas/bloqueio.service.js";
import { textoBloqueio } from "../../../src/features/faturas/bloqueio-texto.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const bloquear = (n, e, bloquear, motivo = "Dados desatualizados") => n.post(`/v1/equipe/dinheiro/empresas/${e.empresa.id}/bloqueio`, { bloquear, motivo });
const le = async (e) => ok(await e.n.get("/v1/empresa")).contaBloqueio;
const vencer = (e) => M.Fatura.create({ empresaId: e.empresa.id, competencia: "2026-01", totalCentavos: 1000, situacao: "aberta", vencimento: "2026-02-10", fechadaEm: new Date(), taxaCentavos: 0 });

test("o texto novo vale para o bloqueio novo; o antigo fica com o do dia, também depois de desativar e reativar; liberar apaga", async () => {
  const { n } = await novaEquipe(), a = await novaEmpresa(), b = await novaEmpresa();
  assert.equal(await le(a), undefined, "ativa não traz nada"); ok(await bloquear(n, a, true));
  const antigo = "A conta está bloqueada. Motivo: Dados desatualizados. Para voltar a publicar, fale com o suporte."; assert.equal((await le(a)).texto, antigo);
  ok(await trocarConteudo(n, "bloqueio", (v) => ({ ...v, equipe: "Publicar está parado. {motivo} Chame a gente.", motivo: "Por quê: {texto}" })));
  ok(await bloquear(n, b, true)); assert.equal((await le(b)).texto, "Publicar está parado. Por quê: Dados desatualizados. Chame a gente."); assert.equal((await le(a)).texto, antigo);
  for (const situacao of ["desativada", "ativa"]) ok(await n.post(`/v1/equipe/contas/empresa/${a.empresa.id}/situacao`, { situacao, ...(situacao === "desativada" && { motivo: "Pedido da equipe." }) }));
  assert.equal((await textoBloqueio(await a.empresa.reload())).texto, antigo);
  ok(await bloquear(n, a, false)); assert.equal((await a.empresa.reload()).bloqueioVersao, null); ok(await bloquear(n, a, true)); assert.match((await le(a)).texto, /^Publicar está parado/);
});
test("por dívida: o texto é o do dia em que a tarefa bloqueou", async () => {
  const { n } = await novaEquipe(), e = await novaEmpresa(); await vencer(e); assert.equal((await bloquearAtrasadas()).bloqueadas, 1);
  ok(await trocarConteudo(n, "bloqueio", (v) => ({ ...v, divida: "Pague para voltar." }))); assert.deepEqual([(await le(e)).texto, (await le(e)).divida], ["A conta está bloqueada. Para voltar a publicar, pague as faturas vencidas.", true]);
});
test("neutro: o painel recusa acusação e chave que não existe, e o motivo que acusa não sai no texto", async () => {
  const { n } = await novaEquipe(), e = await novaEmpresa(), troca = (novo) => trocarConteudo(n, "bloqueio", (v) => ({ ...v, ...novo }));
  for (const novo of [{ equipe: "Bloqueada por fraude." }, { divida: "Pague {valor}." }, { motivo: "Motivo:" }]) assert.equal((await troca(novo)).status, 400, JSON.stringify(novo));
  await e.empresa.update({ situacao: "bloqueada", bloqueioOrigem: "equipe", motivo: "Suspeita de fraude" });
  assert.equal((await le(e)).texto, "A conta está bloqueada. Para voltar a publicar, fale com o suporte.");
});
