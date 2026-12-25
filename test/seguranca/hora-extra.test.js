/** A loja nunca descobre onde mais a pessoa trabalha. Com a hora extra em choque, ela lê só que não dá. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, novoGestor, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const NEUTRO = { error: "sem-disponibilidade", message: "A pessoa não tem disponibilidade neste horário." };
/** A pessoa está na loja, em missão que acaba daqui a 3 horas. `outra`: onde ela tem a próxima, uma hora depois do fim. */
async function cena(outraEm) {
  const e = await novaEmpresa({ unidades: ["Centro", "Secreta"] }), a = await novoAutonomo(), rival = await novaEmpresa({ unidades: ["Rival"] });
  const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -1, pagaAntes: true, pessoas: [[a.conta, "presente", { entradaEm: new Date() }]] });
  const lugar = outraEm === "rival" ? { empresa: rival.empresa, unidade: rival.unidades[0] } : { empresa: e.empresa, unidade: e.unidades[1] };
  const outra = await novaMissao({ ...lugar, emHoras: 4, funcao: "acougue", pessoas: [[a.conta, "confirmada"]] });
  const g = outraEm === "rival" ? e : await novoGestor(e.empresa, "gerente", e.unidades[0].id);
  return { ...e, dona: e, a, m, outra, rival, g, url: `/v1/empresa/missoes/${m.id}` };
}
const segredos = (c) => [c.outra.id, c.rival.empresa.id, c.rival.empresa.nome, "Rival", ...(c.g === c.dona ? [] : ["Secreta"]), "acougue", "Açougu"];
const limpo = (c, corpo, onde) => { const t = Buffer.isBuffer(corpo) ? corpo.toString() : JSON.stringify(corpo); for (const s of segredos(c)) assert.ok(!t.includes(s), `${onde} mostra ${s}`); };

for (const onde of ["rival", "outra unidade da mesma empresa"]) test(`choque em ${onde}: a resposta é só o aviso neutro, e nada mais conta qual é`, async () => {
  const c = await cena(onde), r = await c.g.n.post(`${c.url}/pessoas/${c.a.conta.id}/extra`, { hours: 1.5 });
  assert.equal(r.status, 422); assert.deepEqual(r.corpo, NEUTRO, "nenhum campo a mais");
  for (const rota of [c.url, "/v1/empresa/missoes", "/v1/empresa/base", "/v1/avisos", "/v1/empresa/missoes.csv", `/v1/empresa/pessoas/${c.a.conta.id}`]) { const x = await c.g.n.get(rota); assert.equal(x.status, 200, rota); limpo(c, x.corpo, rota); }
  assert.equal(await M.Evento.count(), 0); assert.equal(await M.Movimento.count(), 0);
});
test("choque com um curso presencial: a mesma recusa, com o mesmo código, e nada fala em curso", async () => {
  const c = await cena("rival"); await M.Participacao.destroy({ where: { missaoId: c.outra.id } });
  const turma = await M.Turma.create({ nome: "Padaria sigilosa", texto: "", lugar: "Rua Escondida", como: "", dia: c.m.dia, inicioMin: 0, duracaoMin: 60, inicioEm: new Date(+c.m.fimEm + 36e5), fimEm: new Date(+c.m.fimEm + 2 * 36e5), lugares: 5, regraVersao: 1 });
  const i = await M.TurmaInscricao.create({ turmaId: turma.id, contaId: c.a.conta.id, inscritaEm: new Date(), regraVersao: 1 }), pedir = (hours) => c.g.n.post(`${c.url}/pessoas/${c.a.conta.id}/extra`, { hours });
  const r = await pedir(1.5); assert.equal(r.status, 422); assert.deepEqual(r.corpo, NEUTRO, "igual ao choque com outra missão");
  for (const rota of [c.url, "/v1/empresa/base", "/v1/avisos", `/v1/empresa/pessoas/${c.a.conta.id}`]) { const x = await c.g.n.get(rota); assert.equal(x.status, 200, rota); assert.doesNotMatch(JSON.stringify(x.corpo), new RegExp(`sigilosa|Escondida|${turma.id}`), rota); }
  assert.equal(await M.Evento.count(), 0); await c.m.update({ pagaAntes: false });
  await i.update({ situacao: "cancelada" }); assert.equal((await pedir(1.5)).status, 200, "cancelada a inscrição, dá para pedir");
});
test("a pessoa reservou outra depois do pedido: não consegue aceitar, e a loja segue só esperando", async () => {
  const c = await cena("rival"), p = await M.Participacao.findOne({ where: { missaoId: c.m.id } }); await p.update({ extraMin: 90, extraEstado: "pedida" });
  const r = await c.a.n.post(`/v1/missoes/${c.m.id}/extra/resposta`, { ok: true }); assert.deepEqual([r.status, r.corpo.error, r.corpo.choque.id], [422, "horario-ocupado", c.outra.id]);
  assert.equal((await p.reload()).extraEstado, "pedida"); assert.equal(await M.Movimento.count(), 0); assert.equal(await M.Evento.count(), 0);
  const v = (await c.g.n.get(c.url)).corpo; assert.deepEqual(v.people[0].extra, { hours: 1.5, stage: "pedida" }); limpo(c, v, "missão");
  assert.equal((await c.a.n.post(`/v1/missoes/${c.m.id}/extra/resposta`, { ok: false })).status, 200); const aviso = await M.Evento.findOne(); assert.match(aviso.titulo, /não pode ficar$/); limpo(c, aviso, "aviso");
});
test("terminar bem na hora em que a outra começa não é choque", async () => {
  const c = await cena("rival"); await c.m.update({ pagaAntes: false }); assert.equal((await c.g.n.post(`${c.url}/pessoas/${c.a.conta.id}/extra`, { hours: 1 })).status, 200);
});
test("aceitar e reservar ao mesmo tempo: só um dos dois passa", async () => {
  for (let i = 0; i < 6; i++) {
    await limpar(); const c = await cena("rival"), livre = await M.Participacao.findOne({ where: { missaoId: c.outra.id } }); await livre.destroy(); await c.outra.update({ funcao: "reposicao" });
    await M.Participacao.update({ extraMin: 90, extraEstado: "pedida" }, { where: { missaoId: c.m.id } });
    const r = await Promise.all([c.a.n.post(`/v1/missoes/${c.m.id}/extra/resposta`, { ok: true }), c.a.n.post(`/v1/missoes/${c.outra.id}/reserva`)]);
    assert.equal(r.filter((x) => x.status < 300).length, 1, JSON.stringify(r.map((x) => [x.status, x.corpo.error]))); assert.equal(r.find((x) => x.status >= 300).corpo.error, "horario-ocupado");
  }
});
