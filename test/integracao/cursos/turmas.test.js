/** Turmas presenciais: lugares, inscrição, cancelamento, mudança de data, presença e o que a conclusão libera. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { cancelarTurma, criarTurma, editarTurma, listarTurmas, verTurma } from "../../../src/features/turmas/turmas-equipe.service.js";
import { marcarTurma } from "../../../src/features/turmas/turmas-marcar.service.js";
import { turmaNoHorario } from "../../../src/features/turmas/turmas.service.js";
import { decidirCarteira } from "../../../src/features/cursos/carteira-decidir.service.js";
import { copiaAutonomo } from "../../../src/features/lgpd/copia-autonomo.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";
import { LUGAR, mandarCarteira, novaTurma, TURMA } from "../../apoio/turmas.js";

const H = 36e5, DIA = 24 * H;
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const turmas = async (q) => (await q.n.get("/v1/cursos")).corpo.turmas;
const erro = async (p) => (await p).corpo.error;
const avisos = (q, titulo) => M.Evento.count({ where: { contaId: q.conta.id, titulo } });

test("a pessoa entra, vê os lugares que restam, sai e libera o lugar para outra", async () => {
  const [eq, a, b] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo()], t = await novaTurma(eq, { seats: 1 });
  assert.deepEqual((await turmas(a)).map((x) => [x.left, x.mine]), [[1, null]]);
  const r = await a.n.post(LUGAR(t.id)); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.deepEqual([r.corpo.turma.left, r.corpo.turma.mine.stage], [0, "inscrita"]);
  assert.equal((await a.n.post(LUGAR(t.id))).status, 200, "o celular repetiu"); assert.equal(await M.TurmaInscricao.count(), 1);
  assert.equal(await erro(b.n.post(LUGAR(t.id))), "turma-lotada"); assert.equal((await b.n.delete(LUGAR(t.id))).status, 404);
  assert.equal((await a.n.delete(LUGAR(t.id))).corpo.turma.mine, null); assert.equal((await a.n.delete(LUGAR(t.id))).status, 200);
  assert.equal((await b.n.post(LUGAR(t.id))).status, 200); assert.equal(await erro(a.n.post(LUGAR(t.id))), "turma-lotada");
});
test("sem conta e gestor não entram; desativada não entra; suspensa entra, porque curso não é missão", async () => {
  const [eq, a, b, g] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo(), await novaEmpresa()], t = await novaTurma(eq);
  assert.equal((await navegador().post(LUGAR(t.id))).status, 401); assert.equal((await g.n.post(LUGAR(t.id))).status, 401);
  await a.conta.update({ situacao: "desativada" }); assert.equal(await erro(a.n.post(LUGAR(t.id))), "conta-desativada");
  await M.Suspensao.create({ contaId: b.conta.id, desde: TURMA().date, ate: TURMA().date, inicioEm: agora(), fimEm: new Date(agora().getTime() + 9 * DIA), motivo: "falta", dias: 7 });
  assert.equal((await b.n.post(LUGAR(t.id))).status, 200);
});
test("turma começa com os lugares da regra; trocar a regra só vale para as próximas", async () => {
  const eq = await novaEquipe(), t = await novaTurma(eq); assert.equal(t.seats, 20);
  await trocarRegras({ TURMA_LUGARES: 7 }); assert.deepEqual([(await verTurma(t.id)).seats, (await novaTurma(eq, { name: "Outra" })).seats], [20, 7]);
});
test("cancelar vai até o prazo do dia da inscrição; turma que muda de dia deixa sair até o começo", async () => {
  const [eq, a, b] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo()], t = await novaTurma(eq); await a.n.post(LUGAR(t.id));
  await trocarRegras({ TURMA_CANCELA_ATE_H: 2 }); await b.n.post(LUGAR(t.id));
  const inicio = (await M.Turma.findByPk(t.id)).inicioEm; adiantar(inicio - Date.now() - 10 * H);
  assert.equal(await erro(a.n.delete(LUGAR(t.id))), "prazo"); assert.equal((await b.n.delete(LUGAR(t.id))).status, 200);
  await editarTurma(eq.conta, t.id, { ...TURMA(), date: t.date, start: 11 }); assert.equal((await a.n.delete(LUGAR(t.id))).status, 200, "mudou depois que ela entrou");
});
test("missão e turma no mesmo horário: a turma diz qual missão é, com a hora extra aceita, e avisa a reserva", async () => {
  const [eq, a, e] = [await novaEquipe(), await novoAutonomo(), await novaEmpresa()], t = await novaTurma(eq), { inicioEm, fimEm } = await M.Turma.findByPk(t.id);
  const antes = (inicioEm - agora()) / H - 4;
  const m = await novaMissao({ ...e, unidade: e.unidades[0], emHoras: antes, horas: 4, pessoas: [[a.conta, "reservada", {}]] });
  assert.equal((await a.n.post(LUGAR(t.id))).status, 200, "encostada não bate"); await a.n.delete(LUGAR(t.id));
  await M.Participacao.update({ extraEstado: "aceita", extraMin: 60 }, { where: { missaoId: m.id } });
  const r = (await a.n.post(LUGAR(t.id))).corpo; assert.deepEqual([r.error, r.choque.id], ["horario-ocupado", m.id]); assert.match(r.message, /Operador de caixa/);
  await M.Participacao.update({ situacao: "saiu" }, { where: { missaoId: m.id } }); await a.n.post(LUGAR(t.id));
  assert.equal((await turmaNoHorario(a.conta.id, { inicioEm, fimEm })).id, t.id); assert.equal(await turmaNoHorario(a.conta.id, { inicioEm: fimEm, fimEm: new Date(+fimEm + H) }), null);
  const outra = await novaTurma(eq, { name: "Estoque", start: 10 }); assert.equal(await erro(a.n.post(LUGAR(outra.id))), "horario-de-turma");
});
test("menos lugares do que inscritos não tira ninguém: só fecha a porta, e fica registrado", async () => {
  const [eq, a, b, c] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], t = await novaTurma(eq, { seats: 3 });
  await a.n.post(LUGAR(t.id)); await b.n.post(LUGAR(t.id)); const e = await editarTurma(eq.conta, t.id, TURMA({ seats: 1 }), "1.1.1.1");
  assert.deepEqual([e.seats, e.taken, e.left, e.people.length], [1, 2, 0, 2]); assert.equal(await erro(c.n.post(LUGAR(t.id))), "turma-lotada");
  assert.deepEqual((await M.Auditoria.findOne({ where: { acao: "turma.editar" } })).detalhe.mudancas, { lugares: [3, 1] }); assert.equal(await avisos(a, "Sua turma mudou de horário"), 0);
});
test("data trocada e turma cancelada avisam quem está dentro, e só quem está", async () => {
  const [eq, a, b] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo()], t = await novaTurma(eq); await a.n.post(LUGAR(t.id)); await b.n.post(LUGAR(t.id)); await b.n.delete(LUGAR(t.id));
  await editarTurma(eq.conta, t.id, TURMA({ start: 14 })); await editarTurma(eq.conta, t.id, TURMA({ start: 14, place: "Rua Nova, 2" })); await cancelarTurma(eq.conta, t.id, { motivo: "Faltou instrutor." });
  for (const [quem, n] of [[a, 1], [b, 0]]) assert.deepEqual([await avisos(quem, "Sua turma mudou de horário"), await avisos(quem, "Sua turma mudou de lugar"), await avisos(quem, "Sua turma foi cancelada")], [n, n, n]);
  assert.deepEqual((await turmas(a)).map((x) => [x.canceled, x.reason]), [[true, "Faltou instrutor."]]); assert.deepEqual(await turmas(b), []);
  assert.equal((await listarTurmas({ situacao: "canceladas" })).total, 1); await assert.rejects(editarTurma(eq.conta, t.id, TURMA()), { code: "turma-cancelada" });
});
test("turma antiga, só com texto, aparece sem inscrição até a equipe marcar o dia", async () => {
  const [eq, a] = [await novaEquipe(), await novoAutonomo()], t = await M.Turma.create({ nome: "Antiga", texto: "", lugar: "Sede", como: "", quandoTexto: "Todo sábado", lugares: 5, regraVersao: 1 });
  assert.equal((await turmas(a))[0].when, "Todo sábado"); assert.equal(await erro(a.n.post(LUGAR(t.id))), "turma-sem-data");
  await editarTurma(eq.conta, t.id, TURMA({ date: "", start: null, hours: null, name: "Antiga nova" })); await editarTurma(eq.conta, t.id, TURMA()); assert.equal((await a.n.post(LUGAR(t.id))).status, 200);
  await assert.rejects(editarTurma(eq.conta, t.id, TURMA({ date: "" })), { code: "data" }); await assert.rejects(criarTurma(eq.conta, TURMA({ date: "2020-01-01" })), { code: "data" }); await assert.rejects(criarTurma(eq.conta, TURMA({ curso: "nada" })), { code: "curso" });
});
test("concluir libera o curso com a origem; desmarcar tira só o que aquela turma liberou", async () => {
  const [eq, a, b, c] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], t = await novaTurma(eq), marcar = (contas, marca) => marcarTurma(eq.conta, t.id, { marcas: contas.map((conta) => ({ conta, marca })) });
  await b.n.post("/v1/cursos/caixa/concluir"); await mandarCarteira(c, ["caixa"]); await decidirCarteira(eq.conta, (await M.Carteira.findOne()).id, { decisao: "aceitar" });
  for (const x of [a, b, c]) await x.n.post(LUGAR(t.id)); const ids = [a, b, c].map((x) => x.conta.id);
  await assert.rejects(marcar(ids, "concluiu"), { code: "cedo" }); adiantar(4 * DIA); await assert.rejects(marcar([...ids, eq.conta.id], "concluiu"), { statusCode: 404 });
  await marcar(ids, "presente"); assert.equal(await M.CursoFeito.count({ where: { origem: "turma" } }), 0);
  await marcar(ids, "concluiu"); await marcar(ids, "concluiu"); assert.equal(await avisos(a, "Curso concluído"), 1);
  const origens = async () => Object.fromEntries((await M.CursoFeito.findAll({ where: { curso: "caixa" } })).map((x) => [ids.indexOf(x.contaId), [x.origem, x.turmaId]]));
  assert.deepEqual(await origens(), { 0: ["turma", t.id], 1: ["curso", null], 2: ["turma", t.id] });
  const v = (await a.n.get("/v1/cursos")).corpo, curso = v.itens.find((x) => x.id === "caixa"); assert.deepEqual([curso.feito, curso.naTurma, v.trainings, v.turmas[0].mine.stage], [true, true, ["caixa"], "concluiu"]);
  assert.equal((await a.n.get("/v1/autonomo/conquistas")).corpo.itens.find((x) => x.name === "Primeiro curso").ok, true);
  await marcar(ids, null); assert.deepEqual(await origens(), { 1: ["curso", null], 2: ["carteira", null] }, "o curso do aplicativo e a carteira ficam");
  assert.equal(await avisos(a, "Corrigimos a sua presença"), 1);
});
test("desmarcar uma turma quando outra do mesmo curso também foi concluída: o curso fica, pela outra", async () => {
  const [eq, a] = [await novaEquipe(), await novoAutonomo()], [t1, t2] = [await novaTurma(eq), await novaTurma(eq, { start: 14 })]; for (const t of [t1, t2]) await a.n.post(LUGAR(t.id)); adiantar(4 * DIA);
  for (const t of [t1, t2]) await marcarTurma(eq.conta, t.id, { marcas: [{ conta: a.conta.id, marca: "concluiu" }] });
  await marcarTurma(eq.conta, t1.id, { marcas: [{ conta: a.conta.id, marca: "faltou" }] }); assert.equal((await M.CursoFeito.findOne()).turmaId, t2.id);
  await marcarTurma(eq.conta, t2.id, { marcas: [{ conta: a.conta.id, marca: null }] }); assert.equal(await M.CursoFeito.count(), 0);
});
test("cópia dos dados leva as inscrições; excluir a conta apaga e devolve o lugar", async () => {
  const [eq, a] = [await novaEquipe(), await novoAutonomo()], t = await novaTurma(eq, { seats: 1 }); await a.n.post(LUGAR(t.id));
  assert.deepEqual((await copiaAutonomo(a.conta)).dados.turmas.map((x) => [x.turma, x.situacao]), [["Caixa na prática", "inscrita"]]);
  const { apagarDados } = await import("../../../src/features/conta-encerrar/apagar-dados.service.js"); await M.sequelize.transaction((transaction) => apagarDados(a.conta, null, transaction));
  assert.equal((await verTurma(t.id)).left, 1);
});
