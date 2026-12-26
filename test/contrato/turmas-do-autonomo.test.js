/** As turmas que chegam na base e o que a tela do autônomo faz com elas: lugares, inscrição e nenhuma outra pessoa. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";
import { doFront } from "../apoio/front.js";
import { LUGAR, novaTurma } from "../apoio/turmas.js";

const { complete } = await doFront("services/live/autonomo-retrato.js"), { canLeave, leftIn, meIn, shown } = await doFront("lib/classes.js");
before(subir); after(descer); beforeEach(limpar);
const turmas = async (a) => { const s = (await a.n.get("/v1/autonomo/base")).corpo; return { cru: s.settings.turmas, tela: complete(s).settings.turmas }; };

test("a turma chega na base com os lugares certos, antes e depois da inscrição, e sem dizer quem mais está nela", async () => {
  const [equipe, a, b] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo({ nome: "Outra Pessoa" })];
  assert.deepEqual((await turmas(a)).cru, []);
  const { id } = await novaTurma(equipe, { seats: 3 });
  assert.equal((await b.n.post(LUGAR(id))).status, 200);
  let t = await turmas(a);
  assert.equal(leftIn(t.tela[0]), 2); assert.equal(meIn(t.tela[0]), undefined);
  await a.n.post(LUGAR(id)); t = await turmas(a);
  const me = meIn(t.tela[0]);
  assert.equal(leftIn(t.tela[0]), 1); assert.equal(me.stage, null); assert.ok(canLeave(t.tela[0], me, 24)); assert.equal(shown(t.tela).length, 1);
  assert.ok(!JSON.stringify(t.cru).includes("Outra"));
  for (const k of ["name", "text", "place", "how", "date", "start", "hours", "seats"]) assert.notEqual(t.tela[0][k], undefined, k);
});
