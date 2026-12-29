import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { avisarQueAbriu } from "../../../src/features/missoes/vaga-aberta.service.js";
import { missoesDaBase } from "../../../src/features/missoes/lista-autonomo.service.js";
import { fichaDe } from "../../../src/features/missoes/requisitos.service.js";
import { comMissao } from "../../../src/features/participacao/participacao.service.js";
import { saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { agora, adiantar } from "../../../src/utils/relogio.js";
import { diaEm, instante, somarDias } from "../../../src/utils/tempo.js";
import { contarConsultas as consultas, descer, limpar, modelos, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir } from "../../apoio/index.js";

const { Conta, CursoFeito, Empresa, Evento, Ganho, Historico, ListaPessoa, Missao, Participacao, Relacao, Suspensao, sequelize } = modelos;
before(subir); after(descer); beforeEach(limpar);
const H = 36e5;
const M = "/v1/missoes", L = "/v1/autonomo/missoes";
const cena = async (extra) => { const e = await novaEmpresa(extra); return { empresa: e.empresa, unidade: e.unidades[0], unidades: e.unidades, dono: e.n, a: await novoAutonomo() }; };
const parte = (m, a) => Participacao.findOne({ where: { missaoId: m.id, contaId: a.conta.id }, order: [["criadoEm", "DESC"]] });
const fila = (quando, chave) => ({ "x-feito-em": new Date(quando).toISOString(), ...(chave && { "idempotency-key": chave }) });
const eu = (r) => r.corpo.people.find((p) => p.id === "voce");
const feitas = async ({ empresa, unidade, a }, n, campos = {}, situacao = "finalizada") => { for (let i = 0; i < n; i++) await novaMissao({ empresa, unidade, emHoras: -48 - i * 24, pessoas: [[a.conta, situacao, campos]] }); };

test("reservar: longe da hora fica reservada, perto já confirma, e a resposta é a missão", async () => {
  const { empresa, unidade, a } = await cena();
  const [longe, perto] = [await novaMissao({ empresa, unidade, emHoras: 30 }), await novaMissao({ empresa, unidade, emHoras: 6 })];
  const r = await a.n.post(`${M}/${longe.id}/reserva`);
  assert.equal(r.status, 201, JSON.stringify(r.corpo)); assert.equal(r.corpo.id, longe.id); assert.equal(eu(r).status, "reservada"); assert.equal(eu(r).name, a.autonomo.nome); assert.equal(eu(r).rating, 0); assert(!("code" in r.corpo));
  assert.equal(eu(await a.n.post(`${M}/${perto.id}/reserva`)).status, "confirmada");
  assert.deepEqual((await Historico.findAll({ order: [["id", "ASC"]] })).map((h) => [h.de, h.para, h.acao]), [[null, "reservada", "reservou"], [null, "confirmada", "reservou"]]);
  const de_novo = await a.n.post(`${M}/${longe.id}/reserva`); assert.equal(de_novo.status, 409); assert.equal(de_novo.corpo.error, "ja-reservada");
});
test("mesma chave: a reserva acontece uma vez e a resposta é igual", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade });
  const [r1, r2] = [await a.n.post(`${M}/${m.id}/reserva`, undefined, { "idempotency-key": "k" }), await a.n.post(`${M}/${m.id}/reserva`, undefined, { "idempotency-key": "k" })];
  assert.deepEqual([r1.status, r2.status], [201, 201]); assert.deepEqual(r1.corpo, r2.corpo); assert.equal(await Participacao.count(), 1);
});
test("último lugar com oito pessoas ao mesmo tempo: só uma ganha", async () => {
  const { empresa, unidade } = await cena(); const m = await novaMissao({ empresa, unidade, vagas: 1 });
  const gente = []; for (let i = 0; i < 8; i++) gente.push(await novoAutonomo());
  const rs = await Promise.all(gente.map((g) => g.n.post(`${M}/${m.id}/reserva`)));
  assert.equal(rs.filter((r) => r.status === 201).length, 1);
  for (const r of rs.filter((x) => x.status !== 201)) { assert.equal(r.status, 409); assert.equal(r.corpo.message, "O último lugar acabou de ser ocupado."); }
  assert.equal(await Participacao.count(), 1);
});
test("duas missões no mesmo horário, tocadas juntas: só uma fica", async () => {
  const { empresa, unidade, a } = await cena();
  const ms = []; for (let i = 0; i < 4; i++) ms.push(await novaMissao({ empresa, unidade, emHoras: 30 + i }));
  const rs = await Promise.all(ms.map((m) => a.n.post(`${M}/${m.id}/reserva`)));
  assert.equal(rs.filter((r) => r.status === 201).length, 1, JSON.stringify(rs.map((r) => r.corpo.message)));
  const nao = rs.find((r) => r.status !== 201); assert.equal(nao.status, 422); assert.equal(nao.corpo.error, "horario-ocupado"); assert.match(nao.corpo.message, /^Você já tem uma missão neste horário: Operador de caixa, /); assert(nao.corpo.choque.id);
  const depois = await novaMissao({ empresa, unidade, emHoras: 60 }); assert.equal((await a.n.post(`${M}/${depois.id}/reserva`)).status, 201);
});
test("missões coladas não batem; a hora extra aceita conta", async () => {
  const { empresa, unidade, a } = await cena();
  const antes = await novaMissao({ empresa, unidade, emHoras: 30, horas: 4, pessoas: [[a.conta, "reservada"]] });
  const colada = await novaMissao({ empresa, unidade, emHoras: 34 });
  await Participacao.update({ extraMin: 60, extraEstado: "aceita" }, { where: { missaoId: antes.id } });
  assert.equal((await a.n.post(`${M}/${colada.id}/reserva`)).status, 422);
  await Participacao.update({ extraEstado: "recusada" }, { where: { missaoId: antes.id } });
  assert.equal((await a.n.post(`${M}/${colada.id}/reserva`)).status, 201);
});
test("o que impede a reserva", async () => {
  const { empresa, unidade, a } = await cena();
  const nega = async (campos, status, error) => { const m = await novaMissao({ empresa, unidade, ...campos }); const r = await a.n.post(`${M}/${m.id}/reserva`); assert.equal(r.status, status, `${error}: ${JSON.stringify(r.corpo)}`); assert.equal(r.corpo.error, error); return r; };
  await nega({ emHoras: -1 }, 422, "ja-comecou"); await nega({ canceladaEm: agora() }, 422, "cancelada");
  assert.deepEqual((await nega({ funcao: "padaria" }, 422, "requisitos")).corpo.falta.cursos, ["padaria"]);
  await nega({ exige: { rating: 0, trainings: ["higiene"], seal: "" } }, 422, "requisitos"); await nega({ funcao: "inventario" }, 422, "requisitos");
  await nega({ exige: { rating: 4, trainings: [], seal: "" } }, 422, "requisitos"); await nega({ exige: { rating: 0, trainings: [], seal: "pontual" } }, 422, "requisitos");
  await CursoFeito.bulkCreate(["padaria", "higiene"].map((curso) => ({ contaId: a.conta.id, curso })));
  const ok = await novaMissao({ empresa, unidade, funcao: "padaria", exige: { rating: 0, trainings: ["higiene"], seal: "" } }); assert.equal((await a.n.post(`${M}/${ok.id}/reserva`)).status, 201);
  const s = await Suspensao.create({ contaId: a.conta.id, desde: diaEm(agora()), ate: somarDias(diaEm(agora()), 3) });
  assert.match((await nega({ emHoras: 60 }, 422, "suspensa")).corpo.message, /^Suas reservas estão suspensas até /);
  await s.update({ fimEm: agora() }); // na hora da volta já pode
  const livre = await novaMissao({ empresa, unidade, emHoras: 60 }); assert.equal((await a.n.post(`${M}/${livre.id}/reserva`)).status, 201);
  await empresa.update({ situacao: "desativada" }); await nega({ emHoras: 90 }, 422, "empresa-parada");
  await empresa.update({ situacao: "bloqueada" }); const m = await novaMissao({ empresa, unidade, emHoras: 90 }); assert.equal((await a.n.post(`${M}/${m.id}/reserva`)).status, 201, "dívida só impede publicar");
  assert.equal((await a.n.post(`${M}/00000000-0000-4000-8000-000000000000/reserva`)).status, 404); assert.equal((await a.n.post(`${M}/x/reserva`)).status, 400);
});
test("nota, presença e conquistas saem de uma consulta só", async () => {
  const c = await cena(); const { a } = c;
  assert.deepEqual(await fichaDe(a.conta.id), { nota: 0, feitas: 0, faltas: 0, presenca: null, cursos: [], conquistas: { confianca: false, pontual: false }, pesos: { nota: 40, presenca: 40, feitas: 20, cheia: 25 } });
  await feitas(c, 9, { notaPessoa: 5 }); await feitas(c, 1, { notaPessoa: 4 });
  const [f, n] = await consultas(() => fichaDe(a.conta.id));
  assert.equal(n, 1); assert.deepEqual([f.nota, f.feitas, f.presenca, f.conquistas], [4.9, 10, 100, { confianca: true, pontual: true }]);
  await feitas(c, 1, {}, "falta"); const g = await fichaDe(a.conta.id); assert.equal(g.presenca, 91); assert.equal(g.conquistas.pontual, false);
});
test("quem foi bloqueado não acha a missão em lugar nenhum e não fica sabendo", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade });
  const sumida = await a.n.get(`${L}/00000000-0000-4000-8000-000000000000`);
  await Relacao.create({ empresaId: empresa.id, contaId: a.conta.id, tipo: "bloqueado" });
  assert.equal((await a.n.get(L)).corpo.total, 0);
  for (const r of [await a.n.get(`${L}/${m.id}`), await a.n.post(`${M}/${m.id}/reserva`), await a.n.put(`/v1/autonomo/salvas/${m.id}`)]) { assert.equal(r.status, 404); assert.deepEqual(r.corpo, sumida.corpo); }
  const minha = await novaMissao({ empresa, unidade, emHoras: 50, pessoas: [[a.conta, "reservada"]] }); const r = await a.n.get(`${L}/${minha.id}`); assert.equal(r.status, 200, "a já reservada continua"); assert(!/bloque/i.test(JSON.stringify(r.corpo)));
});
test("cancelar: até 2 h antes, avisa a loja e quem espera; depois, não", async () => {
  const { empresa, unidade, a } = await cena(); const [b, c, d] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()];
  const m = await novaMissao({ empresa, unidade, vagas: 1, pessoas: [[a.conta, "reservada"]] });
  for (const x of [a, b, c, d]) assert.equal((await x.n.put(`/v1/autonomo/avise-me/${m.id}`)).status, 200);
  await Relacao.create({ empresaId: empresa.id, contaId: c.conta.id, tipo: "bloqueado" }); await d.conta.update({ situacao: "desativada" });
  const r = await a.n.delete(`${M}/${m.id}/reserva`); assert.equal(r.status, 200); assert.deepEqual(r.corpo.people, []);
  const es = await Evento.findAll();
  const loja = es.find((e) => e.empresaId); assert.equal(loja.titulo, `${a.autonomo.nome} cancelou`); assert.match(loja.texto, /O lugar voltou para a lista de missões\.$/); assert.equal(loja.permissao, "missoes"); assert.equal(loja.unidadeId, unidade.id);
  assert.deepEqual(es.filter((e) => e.contaId).map((e) => [e.contaId, e.titulo, e.tipo]), [[b.conta.id, "Abriu um lugar", "abriu"]]);
  assert.equal((await a.n.post(`${M}/${m.id}/reserva`)).status, 201, "pode reservar de novo"); assert.equal(await Participacao.count(), 2);
  const perto = await novaMissao({ empresa, unidade, emHoras: 1.9, pessoas: [[a.conta, "confirmada"]] }); const n = await a.n.delete(`${M}/${perto.id}/reserva`); assert.equal(n.status, 422); assert.match(n.corpo.message, /^Faltam menos de 2 horas/);
  const foi = await novaMissao({ empresa, unidade, emHoras: -1, pessoas: [[a.conta, "confirmada"]] }); assert.match((await a.n.delete(`${M}/${foi.id}/reserva`)).corpo.message, /^A missão já começou/);
  assert.equal((await b.n.delete(`${M}/${foi.id}/reserva`)).status, 404);
});
test("sobrava lugar: cancelar não avisa ninguém; lista de espera grande grava de uma vez", async () => {
  const { empresa, unidade, a } = await cena(); const b = await novoAutonomo();
  const m = await novaMissao({ empresa, unidade, vagas: 3, pessoas: [[a.conta, "reservada"]] }); await ListaPessoa.create({ contaId: b.conta.id, missaoId: m.id, tipo: "avise" });
  await a.n.delete(`${M}/${m.id}/reserva`); assert.equal(await Evento.count({ where: { tipo: "abriu" } }), 0);
  const contas = await Conta.bulkCreate(Array.from({ length: 250 }, (_, i) => ({ tipo: "autonomo", email: `fila${i}@exemplo.com`, senhaHash: "x" })));
  await ListaPessoa.bulkCreate(contas.map((c) => ({ contaId: c.id, missaoId: m.id, tipo: "avise" })));
  const [, n] = await consultas(() => comMissao(m.id, (x, t) => avisarQueAbriu(x, t))); assert.equal(await Evento.count({ where: { tipo: "abriu" } }), 251); assert(n < 15, `${n} consultas`);
  await Evento.destroy({ where: {} }); await m.update({ vagas: 1 }); await Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "reservada" });
  await comMissao(m.id, (x, t) => avisarQueAbriu(x, t)); assert.equal(await Evento.count(), 0, "sem lugar de verdade, não avisa");
});
test("presença: entre 12 h e 2 h, repetir não estraga, e vale a hora em que a pessoa tocou", async () => {
  const { empresa, unidade, a } = await cena(); const nova = (emHoras, s = "reservada") => novaMissao({ empresa, unidade, emHoras, pessoas: [[a.conta, s]] });
  const cedo = await a.n.post(`${M}/${(await nova(13)).id}/presenca`); assert.equal(cedo.status, 422); assert.match(cedo.corpo.message, /^Confirme sua presença a partir de (hoje|amanhã), às /);
  const m = await nova(5); assert.equal(eu(await a.n.post(`${M}/${m.id}/presenca`)).status, "confirmada"); assert.equal((await a.n.post(`${M}/${m.id}/presenca`)).status, 200);
  const tarde = await nova(1.5); assert.equal((await a.n.post(`${M}/${tarde.id}/presenca`)).corpo.error, "prazo");
  assert.equal(eu(await a.n.post(`${M}/${tarde.id}/presenca`, undefined, fila(agora() - H))).status, "confirmada");
  const h = await Historico.findOne({ order: [["id", "DESC"]] }); assert(h.informadoEm < h.em);
  const perdida = await a.n.post(`${M}/${(await nova(1, "perdeu")).id}/presenca`); assert.equal(perdida.corpo.error, "perdeu-lugar"); assert.equal((await a.n.post(`${M}/${(await nova(5, "saiu")).id}/presenca`)).status, 404);
});
test("código: cinco erros travam, mesmo juntos, e acertar zera", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: 0.2, pessoas: [[a.conta, "confirmada"]] });
  const tentar = (code) => a.n.post(`${M}/${m.id}/codigo`, { code, uso: "entrada" });
  for (let i = 0; i < 4; i++) { const r = await tentar("000000"); assert.equal(r.status, 400); assert.equal(r.corpo.message, "Código incorreto. Confira com a loja."); }
  assert.deepEqual((await tentar("123456")).corpo, { ok: true });
  const rs = await Promise.all(Array.from({ length: 9 }, () => tentar("000000"))); assert.deepEqual([400, 429].map((s) => rs.filter((r) => r.status === s).length), [5, 4]);
  const certo = await tentar("123456"); assert.equal(certo.status, 429); assert(certo.cabecalhos.get("retry-after"));
  assert.equal((await a.n.post(`${M}/${m.id}/entrada`, { code: "123456" })).status, 429, "a entrada usa a mesma conta"); assert.equal((await a.n.post(`${M}/${m.id}/entrada`, { manual: true })).status, 200);
  assert.equal((await a.n.post(`${M}/${m.id}/codigo`, { code: "12", uso: "entrada" })).status, 400); assert.equal((await (await novoAutonomo()).n.post(`${M}/${m.id}/codigo`, { code: "123456", uso: "entrada" })).status, 404);
  const cedo = await novaMissao({ empresa, unidade, emHoras: 3, pessoas: [[a.conta, "confirmada"]] }); assert.match((await a.n.post(`${M}/${cedo.id}/codigo`, { code: "123456", uso: "entrada" })).corpo.message, /^O check-in abre hoje|^O check-in abre amanhã/);
});
test("do check-in ao check-out, com internet", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: 0.4, horas: 2, pessoas: [[a.conta, "confirmada"]] });
  assert.equal((await a.n.post(`${M}/${m.id}/entrada`, { code: "999999" })).status, 400); assert.equal((await a.n.post(`${M}/${m.id}/entrada`, {})).status, 400); assert.equal((await a.n.post(`${M}/${m.id}/saida`, { code: "123456" })).corpo.message, "Faça o check-in antes do check-out.");
  const e = await a.n.post(`${M}/${m.id}/entrada`, { code: "123456", posicao: { latitude: -23.5, longitude: -46.6 } }); assert.equal(eu(e).status, "presente"); assert(Math.abs(eu(e).in - (e.corpo.start - 0.4)) < 0.03); assert(!JSON.stringify(e.corpo).includes("46.6"));
  assert.equal((await Historico.findOne()).detalhe.posicao, undefined, "a posição não fica no histórico, que não vence"); assert.equal((await a.n.post(`${M}/${m.id}/entrada`, { code: "123456" })).status, 200, "repetir não muda"); assert.equal(await Historico.count(), 1);
  adiantar(2.5 * H); const s = await a.n.post(`${M}/${m.id}/saida`, { code: "123456" }); assert.equal(eu(s).status, "finalizada"); assert.equal(eu(s).hoursOk, false); assert(eu(s).out > eu(s).in);
  assert.deepEqual((await Evento.findAll({ order: [["em", "ASC"]] })).map((x) => [x.titulo, x.permissao]), [[`${a.autonomo.nome} chegou`, "missoes"], ["Horas para confirmar", "horas"]]); assert.equal(await Ganho.count(), 0, "só paga depois da loja");
});
test("sem autorização, a posição não é guardada", async () => {
  const { empresa, unidade, a } = await cena(); await a.conta.update({ preferencias: { localizacao: "nunca" } });
  const m = await novaMissao({ empresa, unidade, emHoras: 0.1, pessoas: [[a.conta, "confirmada"]] }); await a.n.post(`${M}/${m.id}/entrada`, { manual: true, posicao: { latitude: 1, longitude: 1 } });
  assert.equal((await Historico.findOne()).detalhe.kmDaLoja, undefined);
});
test("chegada sem código: entra, e a saída passa por análise", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: 0, horas: 2, pessoas: [[a.conta, "confirmada"]] });
  const e = await a.n.post(`${M}/${m.id}/entrada`, { manual: true }); assert.equal(eu(e).manual, true); assert.equal(eu(e).status, "presente"); adiantar(2 * H);
  const s = eu(await a.n.post(`${M}/${m.id}/saida`, { code: "123456" })); assert.equal(s.status, "analise"); assert.equal(s.issue.kind, "entrada"); assert.equal(s.issue.stage, "loja"); assert.equal(s.issue.hours, 2);
});
test("entrada fora da janela: com internet explica; da fila vira análise", async () => {
  const { empresa, unidade, a } = await cena(); const nova = (emHoras, extra) => novaMissao({ empresa, unidade, emHoras, horas: 4, pessoas: [[a.conta, "confirmada"]], ...extra });
  assert.equal((await a.n.post(`${M}/${(await nova(2)).id}/entrada`, { code: "123456" })).corpo.error, "cedo"); assert.equal((await a.n.post(`${M}/${(await nova(-6)).id}/entrada`, { code: "123456" })).corpo.error, "ja-terminou");
  assert.equal((await a.n.post(`${M}/${(await nova(2)).id}/entrada`, { code: "123456" }, fila(agora() - H))).corpo.error, "cedo", "missão que nem abriu não vai para análise");
  const boa = await nova(-6); const b = eu(await a.n.post(`${M}/${boa.id}/entrada`, { code: "123456" }, fila(+boa.inicioEm + 5 * 6e4))); assert.equal(b.status, "presente", "feito na hora, chegou depois: vale"); assert(Math.abs(b.in - (await a.n.get(`${L}/${boa.id}`)).corpo.start - 5 / 60) < 0.01);
  const velha = await nova(-30); const v = eu(await a.n.post(`${M}/${velha.id}/entrada`, { code: "123456" }, fila(+velha.inicioEm + 10 * 6e4)));
  assert.equal(v.status, "analise"); assert.equal(v.issue.reason, "celular"); assert.equal(v.issue.stage, "loja"); assert.deepEqual(Object.keys(v.issue).sort(), ["auto", "from", "hours", "kind", "on", "reason", "stage", "text", "to"]);
  assert.equal(v.issue.hours, 4, "10 minutos cabem na tolerância"); assert(Math.abs(v.in - Math.floor(v.in * 60) / 60) < 0.02);
  const lixo = eu(await a.n.post(`${M}/${(await nova(-1)).id}/entrada`, { code: "123456" }, { "x-feito-em": "ontem" })); assert.equal(lixo.status, "analise"); assert.equal(lixo.issue.hours, 4);
});
test("código errado da fila: entrada em análise, a saída completa e a pessoa ainda pode corrigir", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: -5, horas: 4, pessoas: [[a.conta, "confirmada"]] }); const t = +m.inicioEm;
  const e = eu(await a.n.post(`${M}/${m.id}/entrada`, { code: "000000" }, fila(t))); assert.equal(e.status, "analise"); assert.equal(e.issue.reason, "codigo"); assert.equal(e.issue.hours, 4);
  const s = eu(await a.n.post(`${M}/${m.id}/saida`, { code: "123456" }, fila(t + 2 * H))); assert.equal(s.status, "analise"); assert.equal(s.issue.hours, 2); assert.equal(s.issue.kind, "entrada"); assert(s.out > s.in);
  const corrigido = eu(await a.n.post(`${M}/${m.id}/horarios`, { from: s.issue.from, to: s.issue.to, reason: "codigo", hours: 99 })); assert.equal(corrigido.issue.hours, 2);
  assert.equal((await a.n.post(`${M}/${m.id}/horarios`, { from: "08:00", to: "10:00", reason: "codigo" })).status, 422, "a que a pessoa enviou não troca mais");
  const n = await novaMissao({ empresa, unidade, emHoras: -5, horas: 4, pessoas: [[a.conta, "presente", { entradaEm: new Date(agora() - 5 * H) }]] }); const x = eu(await a.n.post(`${M}/${n.id}/saida`, { code: "000000" }, fila(+n.inicioEm + 3 * H)));
  assert.equal(x.status, "analise"); assert.equal(x.issue.kind, "saida"); assert.equal(x.issue.hours, 3);
});
test("falta marcada antes de o check-in sem internet chegar: a prova fica e a loja é avisada", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: -5, pessoas: [[a.conta, "falta", { antes: "confirmada" }]] });
  assert.equal(eu(await a.n.post(`${M}/${m.id}/entrada`, { code: "123456" }, fila(+m.inicioEm))).status, "falta");
  assert.deepEqual([(await Historico.findOne()).acao, (await Historico.findOne()).detalhe.codigoCerto], ["entrada-depois-da-falta", true]); assert.match((await Evento.findOne()).titulo, /fez check-in sem internet$/);
  assert.equal((await a.n.post(`${M}/${m.id}/entrada`, { code: "123456" })).status, 422);
});
test("esqueceu o check-out: até meia hora depois vale; mais tarde vira análise", async () => {
  const { empresa, unidade, a } = await cena(); const nova = (emHoras) => novaMissao({ empresa, unidade, emHoras, horas: 2, pessoas: [[a.conta, "presente", { entradaEm: new Date(agora().getTime() + emHoras * H) }]] });
  assert.equal(eu(await a.n.post(`${M}/${(await nova(-2.4)).id}/saida`, { code: "123456" })).status, "finalizada");
  const s = eu(await a.n.post(`${M}/${(await nova(-9)).id}/saida`, { code: "123456" })); assert.equal(s.status, "analise"); assert.equal(s.issue.reason, "esqueci"); assert.equal(s.issue.hours, 2);
});
test("horários: a conta é do servidor, vira a meia-noite e recusa o que não bate", async () => {
  const { empresa, unidade, a } = await cena();
  // 22h às 2h de anteontem, no fuso da loja.
  const dia = somarDias(diaEm(agora()), -2); const inicioEm = new Date(`${dia}T22:00:00-03:00`);
  const noite = (s, c) => novaMissao({ empresa, unidade, horas: 4, dia, inicioMin: 1320, inicioEm, fimEm: new Date(+inicioEm + 4 * H), pessoas: [[a.conta, s, c]] });
  const m = await noite("confirmada"); const mandar = (corpo) => a.n.post(`${M}/${m.id}/horarios`, { reason: "esqueci", ...corpo });
  assert.equal((await mandar({ from: "08:00", to: "10:00" })).corpo.message, "Confira: estes horários não batem com a missão."); assert.equal((await mandar({ from: "22:00", to: "22:00" })).status, 400);
  assert.equal((await mandar({ from: "22:00", to: "02:00", reason: "x" })).corpo.message, "Escolha um motivo."); assert.equal((await mandar({ from: "25:00", to: "02:00" })).status, 400);
  const r = eu(await mandar({ kind: "saida", from: "21:40", to: "00:30", hours: 80, text: "Fui." })); assert.deepEqual(r.issue, { kind: "entrada", from: "21:40", to: "00:30", hours: 2.5, reason: "esqueci", nome: "Esqueci", text: "Fui.", on: diaEm(agora()), stage: "loja" });
  const e = await Evento.findOne(); assert.deepEqual([e.titulo, e.permissao, e.tipo], ["Confira os horários informados", "horas", "horas"]);
  const saiu = await noite("presente", { entradaEm: inicioEm }); assert.equal(eu(await a.n.post(`${M}/${saiu.id}/horarios`, { from: "22:00", to: "05:00", reason: "outro" })).issue.kind, "saida");
  const futura = await novaMissao({ empresa, unidade, emHoras: 1, pessoas: [[a.conta, "confirmada"]] }); assert.equal((await a.n.post(`${M}/${futura.id}/horarios`, { from: "08:00", to: "09:00", reason: "outro" })).corpo.error, "cedo");
});
test("proposta da loja: aceitar fecha com a conta do servidor, uma vez; ou pede revisão", async () => {
  const { empresa, unidade, a } = await cena(); const dia = somarDias(diaEm(agora()), -1); const inicioEm = new Date(`${dia}T08:00:00-03:00`);
  const proposta = (stage = "outro") => novaMissao({ empresa, unidade, horas: 4, dia, inicioMin: 480, inicioEm, fimEm: new Date(+inicioEm + 4 * H), pagaAntes: true, pessoas: [[a.conta, "analise", { acerto: { kind: "horario", from: "08:00", to: "12:00", hours: 4, reason: "loja", text: "", on: dia, stage, offer: { hours: 99, from: "08:00", to: "11:00" } } }]] });
  const m = await proposta(); const rs = await Promise.all([1, 2].map(() => a.n.post(`${M}/${m.id}/horarios/aceitar`))); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 422]);
  const ok = eu(rs.find((r) => r.status === 200)); assert.deepEqual([ok.status, ok.hoursOk, ok.value], ["finalizada", true, 60]); assert.equal((await Ganho.findAll()).length, 1); assert.equal(await saldoDe(unidade.id), 2000, "uma hora volta para a loja");
  const n = await proposta(); assert.equal(eu(await a.n.post(`${M}/${n.id}/horarios/revisao`)).issue.stage, "revisao"); assert.equal((await a.n.post(`${M}/${n.id}/horarios/aceitar`)).corpo.message, "O caso já está em revisão.");
  assert.equal((await a.n.post(`${M}/${(await proposta("loja")).id}/horarios/aceitar`)).corpo.message, "A loja ainda está conferindo.");
});
test("atraso e entrada negada", async () => {
  const { empresa, unidade, a } = await cena(); const nova = (emHoras, s = "confirmada") => novaMissao({ empresa, unidade, emHoras, pessoas: [[a.conta, s]] });
  const m = await nova(1); assert.equal((await a.n.post(`${M}/${m.id}/atraso`, { minutes: 15 })).corpo.message, "Escolha um tempo."); assert.equal(eu(await a.n.post(`${M}/${m.id}/atraso`, { minutes: 20 })).late, 20); await a.n.post(`${M}/${m.id}/atraso`, { minutes: 20 });
  const e = await Evento.findAll(); assert.equal(e.length, 1); assert.equal(e[0].titulo, `${a.autonomo.nome} vai se atrasar`); assert.match(e[0].texto, /Chega cerca de 20 minutos depois\.$/);
  assert.equal((await a.n.post(`${M}/${(await nova(4)).id}/atraso`, { minutes: 20 })).corpo.error, "cedo"); assert.equal((await a.n.post(`${M}/${m.id}/negada`, { reason: "cheio" })).corpo.error, "cedo"); assert.equal((await a.n.post(`${M}/${m.id}/negada`, {})).corpo.message, "Escolha um motivo.");
  const n = await nova(0); const r = eu(await a.n.post(`${M}/${n.id}/negada`, { reason: "cheio", text: "Falei com o Rui." })); assert.equal(r.status, "barrada"); assert.deepEqual(r.denied, { reason: "cheio", nome: "Disseram que o lugar já foi ocupado", text: "Falei com o Rui.", on: diaEm(agora()), stage: "loja" });
  assert.equal((await a.n.post(`${M}/${n.id}/negada`, { reason: "cheio" })).status, 200); assert.equal(await Evento.count(), 2); assert.equal((await a.n.post(`${M}/${n.id}/entrada`, { manual: true })).status, 422);
  assert.equal((await a.n.post(`${M}/${(await nova(-9)).id}/negada`, { reason: "roupa" })).corpo.error, "ja-terminou");
});
test("hora extra: se bate com outra não dá para aceitar; aceitar cobra o saldo uma vez e avisa a loja", async () => {
  const { empresa, unidade, a } = await cena(); const pedida = (extra) => novaMissao({ empresa, unidade, emHoras: -1, horas: 4, pagaAntes: true, pessoas: [[a.conta, "presente", { entradaEm: agora(), extraMin: 90, extraEstado: "pedida" }]], ...extra });
  const m = await pedida(); const outra = await novaMissao({ empresa, unidade, emHoras: 4, pessoas: [[a.conta, "reservada"]] });
  assert.equal((await a.n.get(`${L}/${m.id}`)).corpo.choque.id, outra.id, "o detalhe já avisa");
  const bate = await a.n.post(`${M}/${m.id}/extra/resposta`, { ok: true }); assert.deepEqual([bate.status, bate.corpo.error, bate.corpo.choque.id], [422, "horario-ocupado", outra.id]); await outra.update({ inicioEm: new Date(+outra.inicioEm + 24 * H), fimEm: new Date(+outra.fimEm + 24 * H) });
  const r = await a.n.post(`${M}/${m.id}/extra/resposta`, { ok: true }); assert.deepEqual(eu(r).extra, { hours: 1.5, stage: "aceita" }); assert.equal(r.corpo.choque, null); await a.n.post(`${M}/${m.id}/extra/resposta`, { ok: true }); assert.equal(await saldoDe(unidade.id), -3000);
  assert.equal((await a.n.post(`${M}/${m.id}/extra/resposta`, { ok: false })).corpo.message, "Você já respondeu este pedido."); assert.equal((await a.n.post(`${M}/${outra.id}/extra/resposta`, { ok: true })).status, 422);
  const n = await pedida({ pagaAntes: false }); assert.equal(eu(await a.n.post(`${M}/${n.id}/extra/resposta`, { ok: false })).extra.stage, "recusada"); assert.deepEqual((await Evento.findAll({ order: [["em", "ASC"]] })).map((e) => e.titulo), [`${a.autonomo.nome} aceitou ficar`, `${a.autonomo.nome} não pode ficar`]);
});
test("nota da loja: até três estrelas pede o motivo; agora não deixa avaliar depois", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: -9, pessoas: [[a.conta, "finalizada"]] }); const dar = (stars, text) => a.n.post(`${M}/${m.id}/avaliacao-loja`, { stars, text });
  assert.equal((await dar(3)).corpo.message, "Com 3 estrelas ou menos, conte o motivo."); assert.equal((await dar(6)).status, 400); assert.equal(eu(await a.n.get(`${L}/${m.id}`)).storeRating, undefined);
  assert.equal(eu(await dar(0)).storeRating, 0); const r = eu(await dar(3, "Faltou água.")); assert.deepEqual([r.storeRating, r.storeText], [3, "Faltou água."]); assert.equal((await dar(3, "Faltou água.")).status, 200); assert.equal((await dar(5)).corpo.error, "ja-avaliada");
  const n = await novaMissao({ empresa, unidade, emHoras: 1, pessoas: [[a.conta, "confirmada"]] }); assert.equal((await a.n.post(`${M}/${n.id}/avaliacao-loja`, { stars: 5 })).status, 422);
});
test("missão cancelada pela loja e outros tipos de conta", async () => {
  const { empresa, unidade, a, dono } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: 0, canceladaEm: agora(), pessoas: [[a.conta, "confirmada"]] });
  assert.equal((await a.n.post(`${M}/${m.id}/entrada`, { manual: true })).corpo.error, "cancelada"); assert.equal((await a.n.post(`${M}/${m.id}/codigo`, { code: "123456", uso: "entrada" })).corpo.error, "cancelada");
  const gerente = await novoGestor(empresa, "gerente", unidade.id); const equipe = await novaEquipe();
  for (const n of [dono, gerente.n, equipe.n, navegador()]) for (const r of [await n.get(L), await n.get(`${L}/${m.id}`), await n.post(`${M}/${m.id}/reserva`), await n.get("/v1/autonomo/salvas"), await n.get("/v1/autonomo/suspensao")]) assert.equal(r.status, 401);
  await a.conta.update({ situacao: "desativada" }); assert.equal((await a.n.get(L)).status, 403);
});
test("a lista: filtros, busca sem acento, ordem, dias e o que está salvo", async () => {
  const { empresa, unidade, unidades, a } = await cena({ nome: "Empório São João", unidades: ["Centro", "Vila Nova"] }); await a.autonomo.update({ latitude: -23.55, longitude: -46.63 });
  const onde = (km) => ({ latitude: -23.55 + km / 111.19, longitude: -46.63 });
  const hoje = diaEm(agora()); const em = (n, h, x) => { const dia = somarDias(hoje, n); const inicioEm = new Date(`${dia}T${String(h).padStart(2, "0")}:00:00-03:00`); return novaMissao({ empresa, unidade, horas: 4, dia, inicioMin: h * 60, inicioEm, fimEm: new Date(+inicioEm + 4 * H), ...x }); };
  const caixa = await em(1, 8, onde(3)); const estoque = await em(1, 14, { funcao: "estoque", centavos: 3000, ...onde(1.2) }); const acougue = await em(2, 20, { funcao: "acougue", centavos: 2100, unidade: unidades[1], ...onde(8) }); const solta = await em(3, 9, { funcao: "hortifruti" });
  await em(4, 9, { vagas: 1, pessoas: [[(await novoAutonomo()).conta, "reservada"]] }); await em(1, 8, { canceladaEm: agora() }); await em(5, 8, { pessoas: [[a.conta, "reservada"]] }); await em(-1, 8);
  const ids = async (q = "") => { const r = await a.n.get(`${L}?${q}`); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.equal(r.corpo.total, r.corpo.itens.length, q); return r.corpo.itens.map((m) => m.id); };
  assert.deepEqual(await ids(), [estoque.id, caixa.id, acougue.id, solta.id], "sem posição vai para o fim"); assert.deepEqual(await ids("ordem=valor"), [estoque.id, acougue.id, caixa.id, solta.id]); assert.deepEqual(await ids("ordem=cedo"), [caixa.id, estoque.id, acougue.id, solta.id]);
  const { corpo } = await a.n.get(L); assert.deepEqual(corpo.itens.map((m) => m.km), [1.2, 3, 8, null]); assert.deepEqual(corpo.porDia, { [somarDias(hoje, 1)]: 2, [somarDias(hoje, 2)]: 1, [somarDias(hoje, 3)]: 1 }); assert(!("notes" in corpo.itens[0]) && !("address" in corpo.itens[0]) && !("code" in corpo.itens[0]));
  assert.deepEqual(await ids("distancia=5"), [estoque.id, caixa.id, solta.id]); assert.deepEqual(await ids("distancia=1"), [solta.id]); assert.deepEqual(await ids("minimo=100"), [estoque.id]); assert.deepEqual(await ids("funcoes=caixa,acougue"), [caixa.id, acougue.id]);
  assert.deepEqual(await ids("periodos=noite"), [acougue.id]); assert.deepEqual(await ids("periodos=manha,tarde"), [estoque.id, caixa.id, solta.id]); assert.deepEqual(await ids("liberadas=true"), [estoque.id, caixa.id, solta.id]); assert.deepEqual(await ids(`dias=${new Date(`${somarDias(hoje, 2)}T12:00:00Z`).getUTCDay()}`), [acougue.id]);
  assert.deepEqual(await ids("busca=ACOUGUE"), [acougue.id]); assert.deepEqual(await ids("busca=hortifruti%20sao"), [solta.id]); assert.deepEqual(await ids("busca=vila%20empório"), [acougue.id]); assert.deepEqual(await ids("busca=%25"), []); assert.deepEqual(await ids(`dia=${somarDias(hoje, 1)}&busca=caixa`), [caixa.id]); assert.equal((await ids("lotadas=true")).length, 1);
  await a.conta.update({ preferencias: { distancia: "2", bloqueados: [somarDias(hoje, 3)] } }); assert.deepEqual(await ids(), [estoque.id]); assert.deepEqual(await ids("distancia=todas"), [estoque.id, caixa.id, acougue.id]); assert.equal((await ids("filtros=nenhum")).length, 4);
  await a.conta.update({ preferencias: { funcoes: ["caixa"] } }); assert.deepEqual(await ids(), [caixa.id]); assert.equal((await ids("funcoes=")).length, 4);
  for (const q of ["funcoes=x", "distancia=3", "dia=2026-13-40", "cursor=abc", "outra=1", "limite=1000"]) assert.equal((await a.n.get(`${L}?${q}`)).status, 400, q);
  await Empresa.update({ situacao: "desativada" }, { where: { id: empresa.id } }); assert.deepEqual(await ids("filtros=nenhum"), []);
});
test("o detalhe diz o que falta, o que pode e as outras vagas da loja", async () => {
  const { empresa, unidade, a } = await cena(); const m = await novaMissao({ empresa, unidade, funcao: "padaria", notas: "Procure Rui.", exige: { rating: 4.5, trainings: ["seguranca"], seal: "pontual" } });
  for (let i = 1; i < 6; i++) await novaMissao({ empresa, unidade, emHoras: 24 + i * 24 });
  const { corpo: d } = await a.n.get(`${L}/${m.id}`); assert.equal(d.podeReservar, false); assert.deepEqual(d.falta, { cursos: ["padaria", "seguranca"], conquista: "pontual", nota: true }); assert.equal(d.notes, "Procure Rui."); assert.equal(d.mais.length, 3); assert.equal(d.pause, null);
  assert.deepEqual(d.requisitos.map((x) => [x.name, x.ok]), [["Curso: Padaria", false], ["Curso: Segurança na loja", false], ["Conquista: Pontual", false], ["Nota 4,5 ou mais", false]]); assert.equal(d.requisitos[2].text, "95% de presença e 5 missões feitas. Você tem: ainda sem nota, 0 missões feitas.");
  await a.n.put(`/v1/autonomo/salvas/${d.mais[0].id}`); const s = (await a.n.get(`${L}/${d.mais[0].id}`)).corpo; assert.deepEqual([s.podeReservar, s.salva, s.aviseMe, s.requisitos], [true, true, false, []]);
  const perdida = await novaMissao({ empresa, unidade, emHoras: 1, pessoas: [[a.conta, "perdeu"]] }); assert.deepEqual((await a.n.get(`${L}/${perdida.id}`)).corpo.lost, ["voce"]); assert.equal((await a.n.get(`${L}/abc`)).status, 400);
});
test("listas: salvar, avisar e esconder loja sem avisar ninguém", async () => {
  const { empresa, unidade, a } = await cena(); const [m, n] = [await novaMissao({ empresa, unidade }), await novaMissao({ empresa, unidade, emHoras: 48 })];
  assert.deepEqual((await a.n.get("/v1/autonomo/salvas")).corpo, { itens: [], proximo: null, total: 0 });
  await a.n.put(`/v1/autonomo/salvas/${n.id}`); await a.n.put(`/v1/autonomo/salvas/${m.id}`); const r = await a.n.put(`/v1/autonomo/salvas/${m.id}`); assert.deepEqual(r.corpo.salvas.sort(), [m.id, n.id].sort());
  const s = (await a.n.get("/v1/autonomo/salvas?limite=1")).corpo; assert.deepEqual([s.itens[0].id, s.total], [m.id, 2]); assert.equal((await a.n.get(`/v1/autonomo/salvas?limite=1&cursor=${s.proximo}`)).corpo.itens[0].id, n.id);
  assert.deepEqual((await a.n.delete(`/v1/autonomo/salvas/${n.id}`)).corpo.salvas, [m.id]); await a.n.put(`/v1/autonomo/avise-me/${m.id}`);
  const e = (await a.n.put(`/v1/autonomo/lojas-escondidas/${empresa.id}`)).corpo; assert.deepEqual([e.aviseMe, e.lojasBloqueadas, e.lojasEscondidas], [[], [empresa.nome], [{ id: empresa.id, nome: empresa.nome }]]);
  assert.equal((await a.n.get(L)).corpo.total, 0); assert.equal((await a.n.get(`${L}/${m.id}`)).status, 200, "foi ela quem escondeu: ainda abre"); assert.equal(await Evento.count(), 0); assert.equal((await a.n.get("/v1/autonomo/lojas-escondidas")).corpo.total, 1);
  await a.n.delete(`/v1/autonomo/lojas-escondidas/${empresa.id}`); assert.equal((await a.n.get(L)).corpo.total, 2); assert.equal((await a.n.put("/v1/autonomo/lojas-escondidas/00000000-0000-4000-8000-000000000000")).status, 404);
});
test("suspensão: ver, justificar e retirar", async () => {
  const { empresa, unidade, a } = await cena(); const S = "/v1/autonomo/suspensao"; assert.deepEqual((await a.n.get(S)).corpo, { pause: null, mission: null }); assert.equal((await a.n.put(`${S}/justificativa`, { reason: "saude" })).corpo.message, "Suas reservas já estão liberadas.");
  const m = await novaMissao({ empresa, unidade, emHoras: -9, pessoas: [[a.conta, "falta"]] }); const hoje = diaEm(agora()); await Suspensao.create({ contaId: a.conta.id, participacaoId: (await parte(m, a)).id, desde: hoje, ate: somarDias(hoje, 3) });
  const v = (await a.n.get(S)).corpo; const { rules, ...pause } = v.pause; assert.deepEqual(rules.PAUSE_DAYS, [1, 3, 7]); assert.deepEqual(pause, { mission: m.id, on: hoje, until: somarDias(hoje, 3), hours: 72, endsAt: instante(somarDias(hoje, 3), 0).toISOString(), kind: "falta", appeal: null }); assert.equal(v.mission.id, m.id);
  assert.equal((await a.n.put(`${S}/justificativa`, { reason: "x" })).corpo.message, "Escolha um motivo."); const j = await a.n.put(`${S}/justificativa`, { reason: "saude", text: " Fui ao médico. ", on: "1999-01-01" }); assert.deepEqual(j.corpo.pause.appeal, { reason: "saude", nome: "Problema de saúde", text: "Fui ao médico.", on: hoje });
  assert.equal((await a.n.delete(`${S}/justificativa`)).corpo.pause.appeal, null); await Suspensao.update({ encerradaEm: agora() }, { where: {} }); assert.equal((await a.n.get(S)).corpo.pause, null);
});
test("histórico e base: o que é da pessoa, o que está perto e nada dos outros", async () => {
  const { empresa, unidade, a } = await cena(); const b = await novoAutonomo(); assert.deepEqual((await a.n.get(`${L}/historico`)).corpo, { itens: [], proximo: null, total: 0 });
  const nova = (emHoras, s, c, x) => novaMissao({ empresa, unidade, emHoras, pessoas: [[a.conta, s, c]], ...x });
  const velhaPaga = await nova(-24 * 90, "finalizada", { horasOkEm: agora() }), velhaAberta = await nova(-24 * 89, "finalizada"), falta = await nova(-50, "falta"), futura = await nova(20, "reservada"), cancelada = await nova(40, "reservada", {}, { canceladaEm: agora() }), perdida = await nova(1, "perdeu"); await nova(-30, "saiu");
  await novaMissao({ empresa, unidade, emHoras: -40, pessoas: [[b.conta, "finalizada"]] }); const vaga = await novaMissao({ empresa, unidade, emHoras: 60, notas: "x" });
  const h = (await a.n.get(`${L}/historico`)).corpo; assert.deepEqual(h.itens.map((m) => m.id), [cancelada.id, falta.id, velhaAberta.id, velhaPaga.id]); const p1 = (await a.n.get(`${L}/historico?limite=3`)).corpo; assert.deepEqual((await a.n.get(`${L}/historico?limite=3&cursor=${p1.proximo}`)).corpo.itens.map((m) => m.id), [velhaPaga.id]);
  const rep = await modelos.Repasse.create({ contaId: a.conta.id, dia: "2026-12-18", centavos: 100, situacao: "pago" }); await Ganho.create({ contaId: a.conta.id, participacaoId: (await parte(velhaPaga, a)).id, missaoId: velhaPaga.id, centavos: 100, repasseId: rep.id });
  const pagas = (await a.n.get(`${L}/historico?pagas=true`)).corpo; assert.deepEqual([pagas.total, pagas.itens[0].paidOn], [1, "2026-12-18"]); assert.equal((await a.n.get(`${L}/historico?pagas=false`)).corpo.total, 3);
  const base = await missoesDaBase(a); assert.deepEqual(new Set(base.map((m) => m.id)), new Set([velhaAberta.id, falta.id, futura.id, cancelada.id, perdida.id, vaga.id])); assert("address" in base.find((m) => m.id === futura.id)); assert.equal(base.find((m) => m.id === vaga.id).notes, "x"); assert.ok(base.find((m) => m.id === vaga.id).address);
});
test("seiscentas vagas: páginas sem repetir nem pular, poucas consultas e rápido", async () => {
  const { empresa, unidade, a } = await cena(); await a.autonomo.update({ latitude: -23.55, longitude: -46.63 }); const gente = []; for (let i = 0; i < 5; i++) gente.push((await novoAutonomo()).conta.id);
  const uma = (await novaMissao({ empresa, unidade, vagas: 6 })).get(); const { id, criadoEm, atualizadoEm, ...modelo } = uma;
  const todas = await Missao.bulkCreate(Array.from({ length: 599 }, (_, i) => ({ ...modelo, inicioEm: new Date(+modelo.inicioEm + (i % 40) * H), fimEm: new Date(+modelo.fimEm + (i % 40) * H), latitude: -23.55 + (i % 7) / 100, longitude: -46.63 })));
  await Participacao.bulkCreate(todas.flatMap((m) => gente.map((contaId) => ({ missaoId: m.id, contaId, situacao: "reservada" }))));
  for (const ordem of ["perto", "valor", "cedo"]) {
    const vistos = []; let cursor = "";
    do { const { corpo } = await a.n.get(`${L}?ordem=${ordem}&limite=100${cursor && `&cursor=${cursor}`}`); assert.equal(corpo.total, 600); vistos.push(...corpo.itens.map((m) => m.id)); cursor = corpo.proximo; } while (cursor);
    assert.equal(vistos.length, 600, ordem); assert.equal(new Set(vistos).size, 600, ordem);
  }
  const [r, n] = await consultas(() => a.n.get(`${L}?limite=100`)); assert.equal(r.corpo.itens.length, 100); assert(n <= 9, `${n} consultas`); // o tempo se mede na carga
  const [base, k] = await consultas(() => missoesDaBase(a)); assert.equal(base.length, 200); assert(k <= 7, `${k} consultas`);
});
test("depois do check-out, a loja confirma e os dois avisos chegam", async () => {
  const { empresa, unidade, dono, a } = await cena(); const m = await novaMissao({ empresa, unidade, emHoras: -2, horas: 2, pessoas: [[a.conta, "presente", { entradaEm: new Date(agora() - 2 * H) }]] });
  assert.equal((await a.n.post(`${M}/${m.id}/saida`, { code: "123456" })).status, 200);
  const r = await dono.post(`/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/horas/confirmar`); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual((await Evento.findAll({ order: [["em", "ASC"]] })).map((e) => [e.titulo, !!e.contaId]), [["Horas para confirmar", false], ["A loja confirmou suas horas", true]]);
  assert.equal(eu(await a.n.get(`${L}/${m.id}`)).value, 40);
});
