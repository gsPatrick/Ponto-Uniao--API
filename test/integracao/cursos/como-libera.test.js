/** Cada curso diz como abre a função: no aplicativo, na turma ou nos dois. A equipe também confirma na ficha da pessoa. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";
import { LUGAR, mandarCarteira, novaTurma } from "../../apoio/turmas.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo ?? "").slice(0, 300)); return r.corpo; };
const curso = (n, dados, id = "caixa") => trocarConteudo(n, "cursos", (l) => l.map((c) => (c.id === id ? { ...c, ...dados } : c)));
const CONCLUIR = "/v1/cursos/caixa/concluir", DIA = 864e5;
const tem = async (p) => ok(await p.n.get("/v1/cursos")).trainings.includes("caixa");
const origem = async (p) => (await M.CursoFeito.findOne({ where: { contaId: p.conta.id, curso: "caixa" } }))?.origem;
async function fazerTurma(e, p) {
  const t = await novaTurma(e); ok(await p.n.post(LUGAR(t.id))); adiantar(4 * DIA);
  return { t, marcar: async (marca) => ok(await e.n.post(`/v1/equipe/turmas/${t.id}/marcas`, { marcas: [{ conta: p.conta.id, marca }] })) };
}

test("presencial: no aplicativo não conclui, e a turma confirmada abre", async () => {
  const e = await novaEquipe(), p = await novoAutonomo(); ok(await curso(e.n, { way: "presencial", by: "empresa" }));
  const r = await p.n.post(CONCLUIR, {}); assert.equal(r.status, 422); assert.equal(r.corpo.error, "so-presencial"); assert.equal(await tem(p), false);
  const x = await fazerTurma(e, p); await x.marcar("concluiu"); assert.equal(await origem(p), "turma"); assert.equal(await tem(p), true);
  ok(await p.n.post(CONCLUIR, {})); assert.equal(await origem(p), "turma", "repetir não muda nada");
  await x.marcar(null); assert.equal(await tem(p), false);
});
test("os dois: qualquer ordem serve, e só abre com as duas partes", async () => {
  const e = await novaEquipe(), a = await novoAutonomo(), b = await novoAutonomo(); ok(await curso(e.n, { way: "ambos" }));
  ok(await a.n.post(CONCLUIR, {})); assert.equal(await tem(a), false, "falta a turma");
  const x = await fazerTurma(e, a); await x.marcar("concluiu"); assert.equal(await tem(a), true);
  const y = await fazerTurma(e, b); await y.marcar("concluiu"); assert.equal(await tem(b), false, "falta o aplicativo");
  ok(await b.n.post(CONCLUIR, {})); assert.equal(await origem(b), "turma");
  await y.marcar(null); assert.equal(await tem(b), false, "desmarcar a turma fecha");
});
test("a equipe confirma na ficha, com aviso e registro; repetir não muda, e desmarcar fecha", async () => {
  const e = await novaEquipe(), p = await novoAutonomo(), rota = `/v1/equipe/contas/autonomo/${p.conta.id}/curso`; ok(await curso(e.n, { way: "presencial" }));
  for (let i = 0; i < 2; i++) ok(await e.n.post(rota, { curso: "caixa", feito: true }));
  assert.equal(await origem(p), "equipe"); assert.equal(await tem(p), true); assert.equal(await M.Auditoria.count({ where: { acao: "curso.liberar", alvo: p.conta.id } }), 1);
  assert.equal(ok(await e.n.get(`/v1/equipe/contas/autonomo/${p.conta.id}`)).cursos.find((c) => c.id === "caixa").origem, "equipe");
  ok(await e.n.post(rota, { curso: "caixa", feito: false })); assert.equal(await tem(p), false);
  assert.equal((await e.n.post(rota, { curso: "nao-tem", feito: true })).status, 404); assert.equal((await p.n.post(rota, { curso: "caixa", feito: true })).status, 401);
});
test("quem já tinha feito no aplicativo continua, mesmo que o curso vire presencial", async () => {
  const e = await novaEquipe(), p = await novoAutonomo(); ok(await p.n.post(CONCLUIR, {})); ok(await curso(e.n, { way: "presencial" }));
  assert.equal(await tem(p), true); ok(await p.n.post(CONCLUIR, {})); assert.equal(await origem(p), "curso");
});
test("curso que não aceita carteira de trabalho recusa o envio", async () => {
  const e = await novaEquipe(), p = await novoAutonomo(); ok(await curso(e.n, { card: false }));
  const r = await mandarCarteira(p, ["caixa"]); assert.equal(r.corpo.error, "so-treinamento"); assert.match(r.corpo.message, /Operador de caixa/); assert.equal((await mandarCarteira(p, ["estoque"])).status < 300, true);
});
test("turmas desligadas e função com treino presencial não ficam juntas, em nenhuma ordem", async () => {
  const e = await novaEquipe(); ok(await curso(e.n, { way: "presencial" }, "padaria"));
  await assert.rejects(async () => { const r = await trocarRegras({ TURMAS_LIGADAS: false }); if (r?.status >= 400) throw new Error(r.corpo.message); }, /presencial/);
  ok(await curso(e.n, { way: "app" }, "padaria")); await trocarRegras({ TURMAS_LIGADAS: false });
  const r = await curso(e.n, { way: "presencial" }, "padaria"); assert.equal(r.corpo.error, "turmas-desligadas");
});
