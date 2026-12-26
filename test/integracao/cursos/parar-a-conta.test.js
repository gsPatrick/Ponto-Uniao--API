/** Conta que para libera na hora os lugares em turmas futuras, por qualquer caminho. Reativar não devolve. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { decidirCarteira } from "../../../src/features/cursos/carteira-decidir.service.js";
import { cancelarTurma } from "../../../src/features/turmas/turmas-equipe.service.js";
import { marcarTurma } from "../../../src/features/turmas/turmas-marcar.service.js";
import { minhasTurmas } from "../../../src/features/turmas/turmas.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, SENHA, subir, trocarRegras } from "../../apoio/index.js";
import { LUGAR, mandarCarteira, novaTurma } from "../../apoio/turmas.js";

before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const DIA = 864e5, daqui = (n) => somarDias(diaEm(agora()), n);
const cena = async () => { const [eq, a] = [await novaEquipe(), await novoAutonomo()]; await a.conta.update({ senhaHash: await guardarSenha(SENHA) }); return { eq, a, id: a.conta.id, situacao: (s) => eq.n.post(`/v1/equipe/contas/autonomo/${a.conta.id}/situacao`, { situacao: s, ...(s === "desativada" && { motivo: "Os documentos venceram." }) }), sair: () => a.n.post("/v1/conta/excluir", { senha: SENHA, confirmacao: "EXCLUIR" }) }; };
const inscricao = (contaId, turmaId) => M.TurmaInscricao.findOne({ where: { contaId, turmaId } }), lugares = async (a, id) => (await a.n.get("/v1/cursos")).corpo.turmas.find((t) => t.id === id).left;
const saidas = () => M.Auditoria.findAll({ where: { acao: "turma.sair" }, raw: true });

test("a equipe desativa: o lugar volta fora do prazo de cancelar, com motivo, aviso e auditoria; reativar não devolve", async () => {
  const c = await cena(), b = await novoAutonomo(), t = await novaTurma(c.eq, { seats: 1, date: daqui(1), start: 0 });
  assert.equal((await c.a.n.post(LUGAR(t.id))).status, 200); assert.equal((await c.a.n.delete(LUGAR(t.id))).corpo.error, "prazo"); assert.equal(await lugares(b, t.id), 0);
  assert.equal((await c.situacao("desativada")).status, 200); assert.equal(await lugares(b, t.id), 1);
  const i = await inscricao(c.id, t.id); assert.deepEqual([i.situacao, i.saida], ["cancelada", "conta-desativada"]); assert.deepEqual((await minhasTurmas(c.id)).map((x) => x.saida), ["conta-desativada"]);
  assert.deepEqual((await saidas()).map((x) => [x.contaId, x.alvo, x.detalhe]), [[c.eq.conta.id, c.id, { turma: t.id, motivo: "conta-desativada" }]]); assert.equal(await M.Evento.count({ where: { contaId: c.id, titulo: "Você saiu da turma Caixa na prática" } }), 1);
  assert.equal((await c.situacao("ativa")).status, 200); assert.equal((await inscricao(c.id, t.id)).situacao, "cancelada"); assert.equal((await b.n.post(LUGAR(t.id))).status, 200); assert.equal((await c.a.n.post(LUGAR(t.id))).corpo.error, "turma-lotada");
  await b.n.delete(LUGAR(t.id)); await M.TurmaInscricao.destroy({ where: { contaId: b.conta.id } }); assert.equal((await c.a.n.post(LUGAR(t.id))).status, 200, "com vaga, entra de novo"); assert.deepEqual([(await inscricao(c.id, t.id)).situacao, (await inscricao(c.id, t.id)).saida], ["inscrita", ""]);
});
test("turma que já começou, terminou ou foi cancelada não muda: presença e curso ficam", async () => {
  const c = await cena(), feita = await novaTurma(c.eq, { date: daqui(1) }), agoraMesmo = await novaTurma(c.eq, { name: "Hoje", curso: "", date: daqui(3), start: 0, hours: 12 }), cancelada = await novaTurma(c.eq, { name: "Cancelada", date: daqui(9) }), futura = await novaTurma(c.eq, { name: "Futura", date: daqui(12) });
  for (const t of [feita, agoraMesmo, cancelada, futura]) assert.equal((await c.a.n.post(LUGAR(t.id))).status, 200); await cancelarTurma(c.eq.conta, cancelada.id, { motivo: "Faltou instrutor." });
  adiantar((await M.Turma.findByPk(agoraMesmo.id)).inicioEm - agora() + 36e5); await marcarTurma(c.eq.conta, feita.id, { marcas: [{ conta: c.id, marca: "concluiu" }] });
  const { mudarConta } = await import("../../../src/features/equipe-apoio/equipe-contas.service.js"); await mudarConta(c.eq.conta, "autonomo", c.id, { situacao: "desativada", motivo: "Os documentos venceram." }, "1.1.1.1");
  assert.deepEqual(await Promise.all([feita, agoraMesmo, cancelada, futura].map(async (t) => (await inscricao(c.id, t.id)).situacao)), ["concluiu", "inscrita", "inscrita", "cancelada"]); assert.equal(await M.CursoFeito.count({ where: { contaId: c.id, turmaId: feita.id } }), 1); assert.equal((await saidas()).length, 1);
});
test("a pessoa pede a exclusão: o lugar volta na hora, com a conta apagada ou só inativada, e o e-mail diz qual turma", async () => {
  const c = await cena(), t = await novaTurma(c.eq, { seats: 1 }); await c.a.n.post(LUGAR(t.id)); assert.equal((await c.sair()).status, 204); assert.equal(await lugares(await novoAutonomo(), t.id), 1); assert.deepEqual((await saidas()).map((x) => [x.contaId, x.detalhe.motivo]), [[c.id, "exclusao"]]);
  const d = await cena(); await d.a.n.post(LUGAR(t.id)); await M.Suspensao.create({ contaId: d.id, desde: daqui(0), ate: daqui(9), inicioEm: agora(), fimEm: new Date(+agora() + 9 * DIA), motivo: "falta", dias: 9 });
  assert.equal((await d.sair()).status, 200); assert.equal((await inscricao(d.id, t.id)).saida, "exclusao"); assert.match(JSON.stringify(enviados.filter((e) => e.para === d.a.conta.email).at(-1)), /curso presencial ficou livre.*Caixa na prática/);
});
test("quem sai porque quis guarda esse motivo", async () => { const c = await cena(), t = await novaTurma(c.eq); await c.a.n.post(LUGAR(t.id)); await c.a.n.delete(LUGAR(t.id)); assert.equal((await inscricao(c.id, t.id)).saida, "pessoa"); });
test("conta em verificação entra em turma enquanto a regra deixa; trocada, fecha só para ela, e quem já entrou fica", async () => {
  const c = await cena(), outra = await novoAutonomo(), t = await novaTurma(c.eq); await mandarCarteira(c.a, ["caixa"]); await decidirCarteira(c.eq.conta, (await M.Carteira.findOne()).id, { decisao: "recusar", recusa: "suspeita", nota: "As datas não batem com o contrato." });
  assert.equal((await c.a.n.post(LUGAR(t.id))).status, 200);
  const nova = await novaTurma(c.eq, { date: daqui(12) }); await trocarRegras({ VERIFICACAO_ENTRA_TURMA: false });
  const nao = await c.a.n.post(LUGAR(nova.id)); assert.deepEqual([nao.status, nao.corpo.error], [422, "conta-em-verificacao"]); assert.doesNotMatch(JSON.stringify(nao.corpo), /fraud|suspeita/i);
  assert.equal((await inscricao(c.id, t.id)).situacao, "inscrita"); assert.equal((await c.a.n.post(LUGAR(t.id))).status, 200, "repetir quem já está dentro não é erro");
  assert.equal((await outra.n.post(LUGAR(nova.id))).status, 200);
  await trocarRegras({ VERIFICACAO_ENTRA_TURMA: true }); const sim = await c.a.n.post(LUGAR(nova.id)); assert.equal(sim.status, 200, JSON.stringify(sim.corpo));
});
