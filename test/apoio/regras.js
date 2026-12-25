/** Peças dos testes de regra versionada. */
import assert from "node:assert/strict";
import { modelos as M, novaMissao } from "./index.js";

/** A loja marca a falta da pessoa; devolve a suspensão que nasceu. Sem missão, cria uma que já começou. */
export async function suspender({ empresa, unidade, n }, pessoa, missao) {
  const m = missao ?? await novaMissao({ empresa, unidade, emHoras: -1, pessoas: [[pessoa.conta, "confirmada"]] });
  const r = await n.post(`/v1/empresa/missoes/${m.id}/pessoas/${pessoa.conta.id}/falta`); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const p = await M.Participacao.findOne({ where: { missaoId: m.id, contaId: pessoa.conta.id } });
  return M.Suspensao.findOne({ where: { participacaoId: p.id } });
}
