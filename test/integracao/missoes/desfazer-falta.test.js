/** Desfazer falta: o prazo da loja, o caminho da equipe e tudo o que precisa voltar ao que era. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { desfazerFaltaPelaEquipe } from "../../../src/features/empresa-missoes/desfazer-falta.service.js";
import { lancar, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { suspensaoAtiva } from "../../../src/features/suspensao/suspensao.service.js";
import { derrubarReservas } from "../../../src/features/tarefas/reservas-suspensas.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const H = 36e5, MOTIVO = "A loja marcou a pessoa errada";
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo));
const livro = async (u) => Number(await M.Movimento.sum("centavos", { where: { unidadeId: u.id } }));
const horasDe = (s) => (s.fimEm - s.inicioEm) / H;
const textos = async (contaId, titulo) => (await M.Evento.findAll({ where: { contaId, titulo }, order: [["em", "ASC"]] })).map((e) => e.texto);
/** Loja com saldo, uma pessoa e uma missão paga antes, de R$ 80 com 10% de taxa, que começou há uma hora. */
async function cena(regraVersao = 1) {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades, a = await novoAutonomo();
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 100_000, texto: "Pix", chave: randomUUID() }, t));
  const nova = (emHoras, situacao = "confirmada", mais = {}) => novaMissao({ empresa: e.empresa, unidade: u, emHoras, pagaAntes: true, taxaPct: 10, pessoas: [[a.conta, situacao, { regraVersao }]], ...mais });
  const url = (m) => `/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}`, parte = (m) => M.Participacao.findOne({ where: { missaoId: m.id, contaId: a.conta.id } });
  return { ...e, u, a, nova, url, parte, m: await nova(-1) };
}

test("a loja desfaz até a hora marcada; um segundo depois, só pelo suporte", async () => {
  const c = await cena(), url = `${c.url(c.m)}/falta`;
  const p = ok(await c.n.post(url)).people[0], { faltaEm } = await c.parte(c.m); assert.equal(Date.parse(p.undoUntil) - faltaEm, 48 * H);
  adiantar(faltaEm.getTime() + 48 * H - agora() - 3000); assert.equal(ok(await c.n.delete(url)).people[0].undoUntil, undefined); assert.equal((await c.parte(c.m)).faltaEm, null);
  ok(await c.n.post(url)); adiantar((await c.parte(c.m)).faltaEm.getTime() + 48 * H - agora() + 1);
  const antes = await saldoDe(c.u.id), r = await c.n.delete(url); nega(r, 422, "prazo-desfazer"); assert.match(r.corpo.message, /terminou em \d\d\/\d\d, às .+ Fale com o suporte\.$/); assert.ok(r.corpo.ate);
  assert.deepEqual([(await c.parte(c.m)).situacao, await saldoDe(c.u.id)], ["falta", antes]);
});
test("desfeita sem internet, dentro do prazo, vale mesmo chegando depois", async () => {
  const c = await cena(), url = `${c.url(c.m)}/falta`; ok(await c.n.post(url));
  const { faltaEm } = await c.parte(c.m); adiantar(faltaEm.getTime() + 49 * H - agora());
  ok(await c.n.delete(url, undefined, { "x-feito-em": String(faltaEm.getTime() + 47 * H) }));
});
test("o prazo é o da reserva: quem reservou na regra X segue a X, e a reserva nova segue a Y", async () => {
  const velha = await cena(1); const y = await trocarRegras({ FALTA_DESFAZER_H: 6 }); const nova = await cena(y);
  for (const c of [velha, nova]) ok(await c.n.post(`${c.url(c.m)}/falta`));
  adiantar(7 * H); nega(await nova.n.delete(`${nova.url(nova.m)}/falta`), 422, "prazo-desfazer"); ok(await velha.n.delete(`${velha.url(velha.m)}/falta`));
});
test("tudo volta: suspensão, faltas, pontuação, saldo com taxa e o pagamento de quem trabalhou", async () => {
  const c = await cena(), reputacao = async () => ok(await c.a.n.get("/v1/autonomo/reputacao")), antes = await reputacao();
  ok(await c.n.post(`${c.url(c.m)}/falta`)); assert.equal(await livro(c.u), 108_800); const com = await reputacao(); assert.equal(com.presenca.faltas, 1); assert.notEqual(com.score, antes.score);
  ok(await c.n.delete(`${c.url(c.m)}/falta`)); assert.deepEqual(await reputacao(), antes); assert.ok(!(await suspensaoAtiva(c.a.conta.id))); assert.equal(await livro(c.u), 100_000);
  const p = await c.parte(c.m), log = await M.Auditoria.findOne({ where: { acao: "falta.desfazer" } }); assert.deepEqual([log.contaId, log.alvo, log.detalhe.missao], [c.conta.id, p.id, c.m.id]);
  assert.match((await textos(c.a.conta.id, "A loja desfez a falta"))[0], /Você já pode reservar de novo\.$/);
  adiantar(5 * H); const hora = (d) => new Intl.DateTimeFormat("pt-BR", { timeZone: c.m.fuso, hour: "2-digit", minute: "2-digit" }).format(d);
  const eu = ok(await c.n.post(`${c.url(c.m)}/horas/informar`, { from: hora(c.m.inicioEm), to: hora(new Date(+c.m.inicioEm + 2 * H)) })).people[0];
  assert.equal(eu.value, 40); assert.equal((await M.Ganho.findOne({ where: { contaId: c.a.conta.id } })).centavos, 4000); assert.equal(await livro(c.u), 104_400, "duas horas e a taxa delas voltam");
});
test("a próxima falta não conta a desfeita, e a segunda de duas encurta quando a primeira some", async () => {
  const c = await cena(), outra = await c.nova(-1), s = (m) => c.parte(m).then((p) => M.Suspensao.findOne({ where: { participacaoId: p.id }, order: [["criadoEm", "DESC"]] }));
  ok(await c.n.post(`${c.url(c.m)}/falta`)); ok(await c.n.post(`${c.url(outra)}/falta`)); assert.equal(horasDe(await s(outra)), 72);
  ok(await c.n.delete(`${c.url(c.m)}/falta`)); assert.equal(horasDe(await s(outra)), 24); assert.match((await textos(c.a.conta.id, "A loja desfez a falta"))[0], /Outra suspensão vale até \d\d\/\d\d, às /);
  const terceira = await c.nova(-1); ok(await c.n.post(`${c.url(terceira)}/falta`)); assert.equal(horasDe(await s(terceira)), 72, "é a segunda, e não a terceira");
  ok(await c.n.delete(`${c.url(terceira)}/falta`)); assert.equal(horasDe(await s(outra)), 24, "desfazer a de depois não mexe na de antes");
});
test("se a suspensão encurtada já teria acabado, a pessoa volta a reservar na hora", async () => {
  const c = await cena(), outra = await c.nova(-1); ok(await c.n.post(`${c.url(c.m)}/falta`)); ok(await c.n.post(`${c.url(outra)}/falta`));
  adiantar(30 * H); assert.ok(await suspensaoAtiva(c.a.conta.id)); ok(await c.n.delete(`${c.url(c.m)}/falta`)); assert.ok(!(await suspensaoAtiva(c.a.conta.id)));
  const livre = await novaMissao({ empresa: c.empresa, unidade: c.u, emHoras: 24, funcao: "reposicao" }); ok(await c.a.n.post(`/v1/missoes/${livre.id}/reserva`), 201);
});
test("as reservas que caíram não voltam sozinhas: a pessoa lê quais foram e reserva de novo", async () => {
  const c = await cena(), depois = await c.nova(24, "reservada", { funcao: "reposicao" }); ok(await c.n.post(`${c.url(c.m)}/falta`)); await derrubarReservas(); assert.equal((await c.parte(depois)).situacao, "perdeu");
  ok(await c.n.delete(`${c.url(c.m)}/falta`)); assert.equal((await c.parte(depois)).situacao, "perdeu");
  assert.match((await textos(c.a.conta.id, "A loja desfez a falta"))[0], /Esta reserva caiu com a falta: Reposição.*, \d\d\/\d\d, .+ Se ainda houver lugar, você pode reservar de novo\.$/);
  ok(await c.a.n.post(`/v1/missoes/${depois.id}/reserva`), 201);
});
test("a equipe desfaz depois do prazo, com motivo, e os dois lados leem", async () => {
  const c = await cena(), eq = await novaEquipe(); ok(await c.n.post(`${c.url(c.m)}/falta`)); adiantar(80 * H); const { id } = await c.parte(c.m);
  for (const motivo of ["curto", "         a", undefined]) await assert.rejects(desfazerFaltaPelaEquipe(eq.conta, id, { motivo }), { code: "dado-invalido", statusCode: 400 });
  await assert.rejects(desfazerFaltaPelaEquipe(eq.conta, randomUUID(), { motivo: MOTIVO }), { code: "nao-existe" });
  assert.deepEqual(await desfazerFaltaPelaEquipe(eq.conta, id, { motivo: MOTIVO }, "1.1.1.1"), { id, status: "confirmada" }); assert.equal(await livro(c.u), 100_000);
  await assert.rejects(desfazerFaltaPelaEquipe(eq.conta, id, { motivo: MOTIVO }), { code: "situacao" });
  const log = await M.Auditoria.findOne({ where: { acao: "falta.desfazer.equipe" } }); assert.deepEqual([log.contaId, log.detalhe.motivo, log.ip], [eq.conta.id, `${MOTIVO}.`, "1.1.1.1"]);
  assert.match((await textos(c.a.conta.id, "A equipe desfez a falta"))[0], /pessoa errada\. Você já pode reservar de novo\.$/);
  assert.equal(await M.Evento.count({ where: { empresaId: c.empresa.id, titulo: `A falta de ${c.a.autonomo.nome} foi desfeita` } }), 1);
});
test("quem não cuida das horas, ou é de outra unidade ou empresa, não desfaz", async () => {
  const c = await cena(), url = `${c.url(c.m)}/falta`; ok(await c.n.post(url));
  const outra = await M.Unidade.create({ empresaId: c.empresa.id, nome: "Norte", endereco: "Rua B, 1" });
  nega(await (await novoGestor(c.empresa, "gerente", outra.id)).n.delete(url), 404, "nao-existe"); nega(await (await novaEmpresa()).n.delete(url), 404, "nao-existe"); assert.equal((await c.a.n.delete(url)).status, 401);
  assert.equal((await c.parte(c.m)).situacao, "falta");
});
