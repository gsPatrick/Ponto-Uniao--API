/** Perfil, Documentos, Camiseta e Reservas do autônomo: as contas da tela, feitas com a resposta de verdade da API. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { marcarTurma } from "../../src/features/turmas/turmas-marcar.service.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, somarDias, subir, trocarRegras } from "../apoio/index.js";
import { FOTO } from "../apoio/anexos.js";
import { doFront } from "../apoio/front.js";
import { LUGAR, novaTurma } from "../apoio/turmas.js";

const { default: badges } = await doFront("components/worker/WorkerProfile/badges.js");
const { default: sealList } = await doFront("components/worker/WorkerProfile/sealData.js");
const { docNow } = await doFront("components/app/ExtraDoc/docs.js");
const { grade, ownCopy, presence, score, seals } = await doFront("lib/worker.js");
const turmas = await doFront("lib/classes.js"), { DEFAULTS } = await doFront("services/settings.js");
before(subir); after(descer); beforeEach(limpar);
const daqui = (n) => somarDias(diaEm(agora()), n), ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
/** O que a tela recebe: os dados da base e os ajustes dela por cima dos padrões. */
async function abrir(a) { const { settings, ...data } = ok(await a.n.get("/v1/autonomo/base")); return { data, settings: { ...DEFAULTS, ...settings } }; }
const semNada = (v, onde, ruins = []) => { if (v === undefined || (typeof v === "number" && !Number.isFinite(v))) ruins.push(onde); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) semNada(x, `${onde}.${k}`, ruins); return ruins; };

for (const quem of ["conta nova", "conta com história"]) test(`reputação e conquistas, ${quem}: a tela mostra os números da API`, async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  if (quem !== "conta nova") {
    for (const [i, nota] of [5, 5, 4, 3, 5].entries()) await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30 - i * 24, funcao: ["caixa", "limpeza", "estoque", "caixa", "padaria"][i], pessoas: [[a.conta, "finalizada", { notaPessoa: nota, notaPessoaTexto: "Bom trabalho." }]] });
    await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -9, pessoas: [[a.conta, "falta"]] });
    ok(await a.n.post("/v1/cursos/higiene/concluir")); ok(await a.n.patch("/v1/autonomo/perfil", { bio: "Gosto de atender.", experiencias: ["Vendas"] }));
  }
  const { data, settings } = await abrir(a), r = ok(await a.n.get("/v1/autonomo/reputacao")), p = presence(data);
  assert.deepEqual([score(data).value, score(data).parts.length, grade(data.worker)], [r.score.value, 3, grade({ rating: r.rating })]);
  assert.deepEqual([p.missed, p.isNew], quem === "conta nova" ? [0, true] : [1, false]);
  const daApi = ok(await a.n.get("/v1/autonomo/conquistas")), lista = daApi.itens ?? daApi, daTela = badges(data, settings);
  assert.deepEqual(daTela.map(({ group, name, now, max, ok: feita }) => [group, name, now, max, feita]), lista.map(({ group, name, now, max, ok: feita }) => [group, name, now, max, feita]));
  assert.deepEqual(Object.fromEntries(seals(data).map((s) => [s.id, s.ok])), data.numeros.seals);
  assert.deepEqual([semNada(sealList(data), "especiais"), semNada(JSON.parse(JSON.stringify(ownCopy(data))), "copia")], [[], []]);
});
test("turmas: a tela sabe o lugar da pessoa, quantos restam e até quando ela pode sair, pela regra do dia da inscrição", async () => {
  const [eq, a, b] = [await novaEquipe(), await novoAutonomo(), await novoAutonomo()], t = await novaTurma(eq, { seats: 3, date: daqui(2) });
  ok(await a.n.post(LUGAR(t.id))); ok(await b.n.post(LUGAR(t.id))); await trocarRegras({ TURMA_CANCELA_ATE_H: 12 });
  const ver = async () => ok(await a.n.get("/v1/cursos")).turmas.find((x) => x.id === t.id), x = await ver();
  assert.deepEqual([x.left, x.seats, x.mine.stage, x.mine.ruleVersion, x.changedAt], [1, 3, "inscrita", 1, ""]);
  assert.equal(new Date(`${x.mine.until}Z`) - new Date(`${x.date}T00:00Z`), (x.start - turmas.leaveHours(x, { at: x.mine.at }, 24)) * 36e5);
  await M.Turma.update({ mudouEm: new Date(+agora() + 6e4) }, { where: { id: t.id } });
  const mudou = await ver(); assert.equal(turmas.leaveHours(mudou, { at: mudou.mine.at }, 24), 0, "mudou de dia depois da inscrição: sai até o começo");
  adiantar((await M.Turma.findByPk(t.id)).inicioEm - agora() + 6e4); await marcarTurma(eq.conta, t.id, { marcas: [{ conta: a.conta.id, marca: "concluiu" }] });
  assert.equal((await ver()).mine.stage, "concluiu");
});
test("documentos e camiseta: cada situação da API tem nome na tela", async () => {
  const [a, eq] = [await novoAutonomo({ endereco: "Rua A, 1, Centro" }), await novaEquipe()];
  ok(await eq.n.post(`/v1/equipe/contas/${a.conta.id}/documentos`, { documento: "endereco", motivo: "Falta o comprovante." }));
  const lugar = ok(await a.n.post("/v1/autonomo/camiseta/comprovante"), 201); ok(await a.n.put(lugar.enviarPara, FOTO));
  ok(await a.n.post("/v1/autonomo/camiseta", { tamanho: "GG", modo: "entrega", comprovante: lugar.id }), 201);
  const { settings: s } = await abrir(a), docs = ok(await a.n.get("/v1/documentos"));
  for (const [id, estado] of Object.entries(s.documentos)) assert.ok(docNow(id, estado, s.docPedido).text, `${id}: ${estado}`);
  assert.deepEqual([s.docPedido.doc, s.docPedido.motivo, docNow("endereco", s.documentos.endereco, s.docPedido).text], ["endereco", "Falta o comprovante.", "Pedido, ainda não enviado"]);
  assert.deepEqual(Object.keys(s.documentos).sort(), docs.enviados.map((d) => d.id).sort()); for (const d of docs.enviados) assert.ok(Array.isArray(d.details) && Array.isArray(d.arquivos), d.id);
  assert.deepEqual(s.camiseta, { tamanho: "GG", modo: "entrega", estado: "pagamento", em: diaEm(agora()), comprovante: `/v1/arquivos/${lugar.id}/conteudo`, valor: 49.99, entrega: 0, total: 49.99, prazo: [10, 15] });
});
test("suspensão: a tela acha a missão, a regra da reserva e quando termina", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -1, pessoas: [[a.conta, "confirmada"]] });
  ok(await loja.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/falta`)); await trocarRegras({ SUSPENSAO_DIAS: [2, 4, 9] });
  const { data } = await abrir(a); assert.ok(data.missions.some((x) => x.id === data.pause.mission), "a missão da falta vem junto");
  assert.deepEqual(data.pause.rules.PAUSE_DAYS, [1, 3, 7]); for (const k of ["ABSENCE_WINDOW", "CANCEL_UNTIL", "CONFIRM_UNTIL", "PAUSE_UNCONFIRMED"]) assert.equal(typeof data.pause.rules[k], "number", k);
  assert.ok(Date.parse(data.pause.endsAt) > agora()); assert.match(data.pause.on, /^\d{4}-\d\d-\d\d/);
});
test("a conquista que a pessoa já tinha continua dela na tela quando a equipe sobe a meta", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, pessoas: [[a.conta, "finalizada", { notaPessoa: 5 }]] });
  const { default: metas } = await doFront("lib/metas.js"), { applyRules } = await doFront("lib/rules.js"), { valores } = await doFront("lib/regras-agora.js"), antes = { ...valores() };
  const v = await trocarRegras({ META_MISSOES: [3, 10, 25, 50, 100] });
  try {
    applyRules({ ...antes, GOAL_DONE: ok(await a.n.get(`/v1/regras/${v}`)).valores.GOAL_DONE });
    const { data, settings } = await abrir(a), nome = metas(valores(), 17)[0].name; assert.deepEqual(data.numeros.ganhas, [nome]);
    const [b] = badges(data, settings); assert.deepEqual([b.name, b.ok, b.now, b.max], [nome, true, 3, 3]);
  } finally { applyRules(antes); }
});
// 26/12/2026: a tela decide entre "Apagar o comentário?" e "Apagar a publicação?" por `pai`, e a API só dizia `comentario`.
test("Comunidade: o que espera a equipe diz de qual conversa é, qual o assunto e se tem foto, como a tela lê", async () => {
  await trocarRegras({ COMUNIDADE_LIGADA: true }); const C = "/v1/comunidade", a = await novoAutonomo();
  ok(await a.n.put(`${C}/eu`, { nome: "Lia", mostra: { foto: false, lugar: false, funcoes: false, conquistas: false, pontos: true } }));
  const p = ok(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "Bom dia, gente." }), 201), { minhas } = ok(await a.n.get(`${C}/eu`));
  assert.deepEqual([minhas.length, minhas[0].pai, minhas[0].assunto, minhas[0].foto], [1, "", "conversa", ""]);
  await M.ComunidadeItem.update({ situacao: "publicada", publicadoEm: agora() }, { where: { contaId: a.conta.id } });
  const id = p.id ?? minhas[0].id; ok(await a.n.post(`${C}/publicacoes/${id}/comentarios`, { texto: "Alguém vai hoje?" }), 201);
  assert.equal(ok(await a.n.get(`${C}/publicacoes/${id}/comentarios`)).itens[0].pai, id);
  await M.ComunidadeItem.update({ situacao: "retirada" }, { where: { contaId: a.conta.id, paiId: id } });
  const [c] = ok(await a.n.get(`${C}/eu`)).minhas; assert.deepEqual([c.pai, c.comentario, c.situacao], [id, true, "retirada"]);
});
