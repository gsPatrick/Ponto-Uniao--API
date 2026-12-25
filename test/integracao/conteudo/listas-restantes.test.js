/** As listas da migração 109: motivos de horas, entrada negada, ganho e fatura; gastos; o que a loja oferece; nomes das situações. E o motivo escolhido sem internet. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { nomeDoOferece } from "../../../src/config/conteudo/oferece.js";
import { conferirLimite, escolher } from "../../../src/features/conteudo/listas.service.js";
import { justificar } from "../../../src/features/suspensao/suspensao.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const nega = (r, campo) => { assert.equal(r.status, 400, JSON.stringify(r.corpo).slice(0, 400)); assert.equal(r.corpo.campo, campo); };
const mexer = (lista, id, novo) => (v) => ({ ...v, [lista]: v[lista].map((i) => (i.id === id ? { ...i, ...novo } : i)) });
const config = async () => ok(await navegador().get("/v1/config"));

test("gasto: tipo novo entra, desligado não, e o gasto antigo guarda o nome do dia e continua editável", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), gasto = { tipo: "Uniforme", valor: 20, nota: "", data: diaEm(agora()) };
  const criar = (tipo) => a.n.post("/v1/autonomo/gastos", { ...gasto, tipo }), feito = ok(await criar("Uniforme"), 201);
  ok(await trocarConteudo(n, "opcoes", (v) => ({ ...v, gastos: [...v.gastos.map((i) => (i.id === "uniforme" ? { ...i, ligado: false } : i)), { id: "ferramenta", nome: "Ferramenta", ligado: true }] })));
  nega(await criar("Uniforme"), "tipo"); assert.equal(ok(await criar("ferramenta"), 201).tipo, "Ferramenta");
  assert.equal(ok(await a.n.patch(`/v1/autonomo/gastos/${feito.id}`, { ...gasto, valor: 30 })).tipo, "Uniforme");
  assert.ok((await config()).opcoes.gastos.some(([nome]) => nome === "Ferramenta"));
});
test("o que a loja oferece: desligado não entra em missão nova, e a missão antiga mostra o nome do dia dela", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), e = await novaEmpresa(), nova = () => novaMissao({ empresa: e.empresa, unidade: e.unidades[0], oferece: ["lanche"] });
  const antiga = await nova(); await M.Missao.findByPk(antiga.id).then((m) => assert.ok(m.conteudoVersao));
  ok(await trocarConteudo(n, "opcoes", (v) => mexer("oferece", "lanche", { nome: "Café da tarde" })(mexer("oferece", "armario", { ligado: false })(v))));
  const recente = await nova(), ver = async (m) => ok(await a.n.get(`/v1/autonomo/missoes/${m.id}`));
  const nomes = async (m) => { const r = await ver(m); return (r.missao ?? r).perkNames; };
  assert.deepEqual([await nomes(antiga), await nomes(recente)], [["Lanche"], ["Café da tarde"]]); assert.equal(nomeDoOferece("lanche"), "Café da tarde");
  const c = await config(); assert.ok(!c.regras.PERKS.some(([id]) => id === "armario")); assert.deepEqual(c.desligados.oferece, [["armario", "Armário"]]);
  await assert.rejects(escolher("opcoes", "oferece", "armario", { campo: "perks", erro: "x" }), { extra: { campo: "perks" } });
});
test("tamanho de cada explicação: o do painel vale em horários, entrada negada, valores, cobrança e suporte", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), e = await novaEmpresa(), limites = ["acertoDeHoras", "entradaNegada", "contestacaoDoGanho", "contestacaoDaFatura"];
  ok(await trocarConteudo(n, "limites", (v) => ({ ...v, ...Object.fromEntries(limites.map((k) => [k, 50])), mensagemDoSuporte: 200 })));
  const longo = "a".repeat(51), nova = (emHoras, s) => novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras, pessoas: [[a.conta, s]] }), uuid = "00000000-0000-4000-8000-000000000001";
  nega(await a.n.post(`/v1/missoes/${(await nova(0, "confirmada")).id}/negada`, { reason: "cheio", text: longo }), "text");
  const m = await M.Missao.findByPk((await nova(-9, "presente")).id), { relogio } = await import("../../../src/utils/relato.js");
  nega(await a.n.post(`/v1/missoes/${m.id}/horarios`, { from: relogio(m, m.inicioEm), to: relogio(m, m.fimEm), reason: "esqueci", text: longo }), "text");
  nega(await a.n.post("/v1/autonomo/contestacoes", { mission: uuid, motivo: "outro", texto: longo }), "texto"); nega(await a.n.post(`/v1/autonomo/retidos/${uuid}/contestar`, { text: longo }), "text");
  nega(await e.n.post("/v1/empresa/contestacoes", { bill: uuid, item: uuid, motivo: "outro", texto: longo }), "texto");
  const { assuntos } = (await config()).suporte; nega(await a.n.post("/v1/suporte/pedidos", { tipo: "suporte", assunto: assuntos.autonomo.suporte[0], texto: "a".repeat(201) }), "texto");
});
test("situação do pedido: o nome muda, e a situação não", async () => {
  const { n } = await novaEquipe();
  ok(await trocarConteudo(n, "situacoes", (v) => ({ ...v, atendimento: "Estamos vendo" }))); assert.equal((await config()).suporte.situacoes.atendimento, "Estamos vendo");
  assert.equal((await trocarConteudo(n, "situacoes", (v) => ({ ...v, nova: "Nova" }))).status, 400);
});
test("motivos de ganho e de fatura saem na configuração e mudam no painel", async () => {
  const { n } = await novaEquipe(), pede = (lista, id) => escolher("motivos", lista, id, { campo: "motivo", erro: "x" });
  ok(await trocarConteudo(n, "motivos", (v) => mexer("ganho", "falta", { ligado: false })(mexer("fatura", "nao-veio", { nome: "Não apareceu" })(v))));
  await assert.rejects(pede("ganho", "Missão que falta"), { extra: { campo: "motivo" } }); assert.equal((await pede("fatura", "A pessoa não veio")).nome, "Não apareceu", "o front aberto antes ainda manda o nome antigo");
  const { motivos } = await config(); assert.ok(!motivos.ganho.some(([nome]) => nome === "Missão que falta")); assert.ok(motivos.fatura.some(([nome]) => nome === "Não apareceu"));
});
test("escolhido sem internet: vale o motivo que existia na hora, com o nome de lá; depois de desligado, não", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), e = await novaEmpresa();
  const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -30, pessoas: [[a.conta, "falta"]] }), p = await M.Participacao.findOne({ where: { missaoId: m.id } });
  const s = await M.Suspensao.create({ contaId: a.conta.id, participacaoId: p.id, motivo: "falta", desde: diaEm(agora()), ate: "2099-01-01", fimEm: new Date("2099-01-01") });
  const antes = agora(); adiantar(60e3);
  ok(await trocarConteudo(n, "motivos", mexer("falta", "saude", { nome: "Doença", ligado: false }))); ok(await trocarConteudo(n, "limites", (v) => ({ ...v, justificativa: 50 })));
  adiantar(60e3);
  const quem = (em) => ({ conta: a.conta, autonomo: a.autonomo, feito: { em: em ?? agora(), informado: em ?? null } }), texto = "a".repeat(60);
  await assert.rejects(justificar(quem(), { reason: "saude", text: "" }), { extra: { campo: "reason" } }); await assert.rejects(conferirLimite("justificativa", texto, "text"), { extra: { campo: "text" } });
  await justificar(quem(antes), { reason: "saude", text: texto }); assert.equal((await s.reload()).justificativa.nome, "Problema de saúde");
});
