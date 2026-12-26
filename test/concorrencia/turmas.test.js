import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { mudarConta } from "../../src/features/equipe-apoio/equipe-contas.service.js";
import { decidirCarteira } from "../../src/features/cursos/carteira-decidir.service.js";
import { cancelarTurma } from "../../src/features/turmas/turmas-equipe.service.js";
import { marcarTurma } from "../../src/features/turmas/turmas-marcar.service.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, somarDias, subir } from "../apoio/index.js";
import { LUGAR, mandarCarteira, novaTurma } from "../apoio/turmas.js";

before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const VEZES = 8;
test("dez pessoas no último lugar da turma: só uma entra", async () => {
  const eq = await novaEquipe(), gente = []; for (let i = 0; i < 10; i++) gente.push(await novoAutonomo());
  for (let i = 0; i < VEZES; i++) { const t = await novaTurma(eq, { seats: 1, date: somarDias("2030-01-01", i) }); const rs = await Promise.all(gente.map((a) => a.n.post(LUGAR(t.id)))); assert.deepEqual(rs.map((r) => r.status).sort(), [200, ...Array(9).fill(409)]); }
});
test("a mesma pessoa em duas turmas do mesmo horário, ao mesmo tempo: fica em uma", async () => {
  const [eq, a] = [await novaEquipe(), await novoAutonomo()], ts = [await novaTurma(eq), await novaTurma(eq, { name: "Outra" })];
  for (let i = 0; i < VEZES; i++) { const rs = await Promise.all(ts.map((t) => a.n.post(LUGAR(t.id)))); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 422]); await M.TurmaInscricao.destroy({ where: {} }); }
});
test("entrar enquanto a equipe cancela: ou não entra, ou entra e recebe o aviso", async () => {
  const eq = await novaEquipe(), a = await novoAutonomo();
  for (let i = 0; i < VEZES; i++) { const t = await novaTurma(eq); const [r] = await Promise.all([a.n.post(LUGAR(t.id)), cancelarTurma(eq.conta, t.id, { motivo: "Faltou instrutor." })]); assert.equal(await M.Evento.count({ where: { titulo: "Sua turma foi cancelada" } }), r.status === 200 ? 1 : 0); await M.Evento.destroy({ where: {} }); }
});
test("marcar a conclusão enquanto a carteira é recusada: a função fica aberta pelo curso, sem travar", async () => {
  const [eq, a] = [await novaEquipe(), await novoAutonomo()], t = await novaTurma(eq); await a.n.post(LUGAR(t.id)); await mandarCarteira(a, ["caixa"]); adiantar(4 * 864e5);
  await Promise.all([marcarTurma(eq.conta, t.id, { marcas: [{ conta: a.conta.id, marca: "concluiu" }] }), decidirCarteira(eq.conta, (await M.Carteira.findOne()).id, { decisao: "recusar", recusa: "ilegivel" })]);
  assert.deepEqual((await M.CursoFeito.findAll({ raw: true })).map((x) => [x.curso, x.origem]), [["caixa", "turma"]]);
});
test("entrar na turma e reservar missão no mesmo horário, ao mesmo tempo: só um dos dois vale", async () => {
  const [eq, a, e] = [await novaEquipe(), await novoAutonomo(), await novaEmpresa()], t = await novaTurma(eq), { inicioEm } = await M.Turma.findByPk(t.id);
  for (let i = 0; i < VEZES; i++) { const m = await novaMissao({ ...e, unidade: e.unidades[0], funcao: "estoque", emHoras: (inicioEm - agora()) / 36e5 }); const rs = await Promise.all([a.n.post(LUGAR(t.id)), a.n.post(`/v1/missoes/${m.id}/reserva`)]); assert.equal(rs.filter((r) => r.status < 300).length, 1, JSON.stringify(rs.map((r) => r.corpo.error))); await M.TurmaInscricao.destroy({ where: {} }); await M.sequelize.query("TRUNCATE participacoes CASCADE"); }
});
const desativar = (eq, a) => mudarConta(eq.conta, "autonomo", a.conta.id, { situacao: "desativada", motivo: "Os documentos venceram." }, "1.1.1.1");
const dentro = (turmaId) => M.TurmaInscricao.findAll({ where: { turmaId, situacao: "inscrita" }, raw: true });
test("desativar quem está no último lugar enquanto outra pessoa tenta entrar: nunca duas, e o lugar volta", async () => {
  const [eq, b] = [await novaEquipe(), await novoAutonomo()];
  for (let i = 0; i < VEZES; i++) {
    const a = await novoAutonomo(), t = await novaTurma(eq, { seats: 1, date: somarDias("2030-01-01", i) }); await a.n.post(LUGAR(t.id));
    const [r] = await Promise.all([b.n.post(LUGAR(t.id)), desativar(eq, a)]); assert.ok([200, 409].includes(r.status), JSON.stringify(r.corpo));
    if (r.status === 409) assert.equal((await b.n.post(LUGAR(t.id))).status, 200, "o lugar ficou livre"); assert.deepEqual((await dentro(t.id)).map((x) => x.contaId), [b.conta.id]);
  }
});
test("entrar na turma enquanto a conta é desativada: ninguém desativado fica com lugar", async () => {
  const eq = await novaEquipe(), t = await novaTurma(eq);
  for (let i = 0; i < VEZES; i++) { const a = await novoAutonomo(), [r] = await Promise.all([a.n.post(LUGAR(t.id)), desativar(eq, a)]); assert.ok([200, 401, 403].includes(r.status), JSON.stringify(r.corpo)); assert.equal((await dentro(t.id)).length, 0); }
});
