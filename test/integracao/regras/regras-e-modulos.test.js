/** Pontuação, conquistas, seguro, fatura, guarda dos acessos, dinheiro automático e partes que ligam e desligam: o antigo segue a regra dele, e o novo, a nova. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regra } from "../../../src/config/regras.js";
import { LIMITES } from "../../../src/features/equipe-apoio/equipe-regras.constants.js";
import { velho } from "../../../src/features/avisos/avisos-regras.service.js";
import { avisarVencimentos, bloquearAtrasadas } from "../../../src/features/faturas/bloqueio.service.js";
import { cobrarFatura } from "../../../src/features/pagamentos/cobrar.service.js";
import { apagarVencidos, referenciaDe, trocarSessoesPorRegistros } from "../../../src/features/registros-acesso/registros-acesso.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, subir, trocarRegras } from "../../apoio/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";

const H = 36e5, D = 24 * H, REGRAS = "/v1/equipe/regras", MOTIVO = "Teste das regras.";
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => { assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo)); return r.corpo; };
const cena = async () => { const e = await novaEmpresa(); return { ...e, unidade: e.unidades[0], missao: (extra) => novaMissao({ empresa: e.empresa, unidade: e.unidades[0], ...extra }) }; };
const feitas = async (c, a, quantas, extra = {}) => { for (let i = 0; i < quantas; i++) await c.missao({ emHoras: -30 - i * 24, pessoas: [[a.conta, "finalizada", { notaPessoa: 5, ...extra }]] }); };
const ver = async (a) => ok(await a.n.get("/v1/autonomo/reputacao"));
const conquista = async (a, nome) => ok(await a.n.get("/v1/autonomo/conquistas")).itens.find((i) => i.name === nome);

test("pesos: em todos, muda na hora; em novas, cada missão conta com os pesos do dia dela", async () => {
  const c = await cena(), a = await novoAutonomo(), partes = async () => (await ver(a)).score.parts.map((p) => p.max);
  await feitas(c, a, 1);
  assert.deepEqual(await partes(), [40, 40, 20]);
  await trocarRegras({ PONTUACAO_VALE: "novas", PESO_NOTA: 60, PESO_PRESENCA: 20 });
  assert.deepEqual(await partes(), [40, 40, 20], "a missão é da versão 1");
  await feitas(c, a, 1);
  assert.deepEqual(await partes(), [50, 30, 20], "uma de cada");
  const nova = await novoAutonomo();
  assert.deepEqual((await ver(nova)).score.parts.map((p) => p.max), [60, 20, 20], "sem história, valem os de agora");
  await trocarRegras({ PONTUACAO_VALE: "todos" });
  const { score } = await ver(a); assert.deepEqual(score.parts.map((p) => p.max), [60, 20, 20]); assert.equal(score.value, score.parts.reduce((t, p) => t + p.got, 0));
});
test("pesos que não somam 100 são recusados, e a prévia avisa que a pontuação de todos muda", async () => {
  const { n } = await novaEquipe(), previa = (valores) => n.post(`${REGRAS}/previa`, { valores });
  assert.match(nega(await previa({ PESO_NOTA: 50 }), 400, "dado-invalido").message, /somar 100/);
  assert.deepEqual(ok(await previa({ PESO_NOTA: 50, PESO_PRESENCA: 30 })).avisos, ["A pontuação de quem já trabalha pode mudar na hora."]);
  assert.deepEqual(ok(await previa({ PONTUACAO_VALE: "novas" })).avisos.length, 1);
});
test("conquista que abre missão: cada missão segue os critérios do dia em que foi publicada", async () => {
  const c = await cena(), a = await novoAutonomo(); await feitas(c, a, 5);
  const exige = { rating: 0, trainings: [], seal: "pontual" }, antiga = await c.missao({ emHoras: 30, exige });
  await trocarRegras({ SELO_PONTUAL_MISSOES: 6 }); const nova = await c.missao({ emHoras: 60, exige });
  assert.match(JSON.stringify(ok(await a.n.get(`/v1/autonomo/missoes/${nova.id}`))), /95% de presença e 6 missões feitas/);
  assert.equal((await a.n.post(`/v1/missoes/${nova.id}/reserva`)).status, 422);
  ok(await a.n.post(`/v1/missoes/${antiga.id}/reserva`), 201);
  // 100% com uma falta: a conta não pode dividir por zero nem prometer o que não acontece.
  await c.missao({ emHoras: -500, pessoas: [[a.conta, "falta"]] }); await trocarRegras({ SELO_PONTUAL_PCT: 100 });
  assert.match((await ver(a)).seals.find((s) => s.id === "pontual").steps[0].text, /1 falta na conta/);
});
test("meta que sobe não tira a conquista de quem já ganhou; meta que desce dá a quem chega", async () => {
  const c = await cena(), [a, b] = [await novoAutonomo(), await novoAutonomo()]; await feitas(c, a, 3); await feitas(c, b, 2);
  assert.equal((await conquista(a, "Dez missões")).ok, false);
  await trocarRegras({ META_MISSOES: [1, 3, 25, 50, 100] });
  assert.deepEqual([(await conquista(a, "Três missões")).ok, (await conquista(b, "Três missões")).ok], [true, false]);
  await trocarRegras({ META_MISSOES: [1, 20, 25, 50, 100] });
  assert.deepEqual(await conquista(a, "Vinte"), { group: "Missões", name: "Vinte", text: "Vinte missões cumpridas", now: 20, max: 20, ok: true, left: "20 de 20" });
  assert.equal((await conquista(b, "Vinte")).ok, false);
  assert.deepEqual((await M.ConquistaGanha.findAll({ raw: true })).map((g) => [g.contaId, g.conquista]), [[a.conta.id, "missoes-2"]]);
  const { n } = await novaEquipe();
  for (const ruim of [[1, 10], [1, 10, 10, 50, 100], [100, 50, 25, 10, 1]]) assert.equal((await n.post(`${REGRAS}/previa`, { valores: { META_MISSOES: ruim } })).status, 400);
});
test("seguro: as horas antes são as da missão, e o texto da tela acompanha a regra", async () => {
  const c = await cena(), a = await novoAutonomo(), em = (emHoras) => c.missao({ emHoras, pessoas: [[a.conta, "confirmada"]] });
  const antiga = await em(4); await trocarRegras({ SEGURO_ANTES_H: 6, SEGURO_DEPOIS_H: 0 }); const nova = await em(5);
  const { missoes, cobre, horas, depois } = ok(await a.n.get("/v1/seguro"));
  assert.deepEqual([missoes.map((m) => m.id), horas, depois], [[nova.id], 6, 0]); assert.ok(cobre.includes("De 6 horas antes do início até o fim."), JSON.stringify(cobre));
  adiantar(2.5 * H); assert.deepEqual(ok(await a.n.get("/v1/seguro")).missoes.map((m) => m.id).toSorted(), [antiga.id, nova.id].toSorted());
});
test("fatura: aviso, folga e prazos seguem a versão em que nasceram", async () => {
  const c = await cena(), hoje = diaEm(agora()), fatura = (dias, versao, competencia) => M.Fatura.create({ empresaId: c.empresa.id, unidadeId: c.unidade.id, competencia, vencimento: somarDias(hoje, dias), totalCentavos: 1000, taxaCentavos: 0, fechadaEm: agora(), situacao: "aberta", regraVersao: versao });
  const velha = await fatura(6, 1, "2026-10"), v = await trocarRegras({ FATURA_AVISA_DIAS: 10, FATURA_PIX_H: 48, PAGAMENTO_INFORMADO_DIAS: 1 }), nova = await fatura(6, v, "2026-11");
  await avisarVencimentos(); assert.deepEqual((await M.Evento.findAll({ where: { tipo: "fatura" } })).map((e) => e.chave), [`fatura:${nova.id}:perto`]);
  const gestor = { id: c.gestor?.id ?? null, nome: "Teste", empresaId: c.empresa.id, unidadeId: null };
  const pix = await cobrarFatura(gestor, velha.id, "pix"); assert.equal(Math.round((new Date(pix.venceEm) - agora()) / H), 48, "a cobrança é nova, mesmo de fatura antiga");
  const boleto = await cobrarFatura(gestor, nova.id, "boleto"); await M.Cobranca.update({ informadaEm: agora(), informadaPor: "Rita" }, { where: { id: boleto.id } });
  await assert.rejects(cobrarFatura(gestor, nova.id, "pix"), (e) => e.code === "pagamento-informado");
  adiantar(1.1 * D); ok({ status: 200, corpo: await cobrarFatura(gestor, nova.id, "pix") });
  await bloquearAtrasadas();
});
test("guarda dos acessos: quem saiu antes segue o prazo do dia da saída, e menos de 6 meses nem o banco aceita", async () => {
  const [a, b] = [await novoAutonomo(), await novoAutonomo()], sair = (x) => M.sequelize.transaction((t) => trocarSessoesPorRegistros(x.conta.id, t));
  await sair(a); await trocarRegras({ GUARDA_ACESSO_MESES: 12 }); await sair(b);
  const restam = async () => (await M.RegistroAcesso.findAll()).map((r) => [r.referencia, r.guardaMeses]);
  adiantar(200 * D); await apagarVencidos(); assert.deepEqual(await restam(), [[referenciaDe(b.conta.id), 12]]);
  adiantar(370 * D); await apagarVencidos(); assert.deepEqual(await restam(), []);
  adiantar(0); const { n } = await novaEquipe();
  assert.match(nega(await n.post(`${REGRAS}/previa`, { valores: { GUARDA_ACESSO_MESES: 5 } }), 400, "dado-invalido").message, /mínimo é 6/);
  await assert.rejects(M.RegistroAcesso.create({ referencia: "x", ip: "", entrouEm: agora(), ultimoAcesso: agora(), guardaMeses: 5 }));
  assert.match(JSON.stringify(ok(await n.get("/v1/config")).legal), /registros de acesso: pelo menos 12 meses/);
});
test("partes do aplicativo: desligada recusa o novo e deixa terminar o que começou; religada, volta", async () => {
  await trocarRegras({ COMUNIDADE_LIGADA: true, CAMISETA_VALOR: 0 }); // a Comunidade começa desligada
  const a = await novoAutonomo({ endereco: "Rua Exemplo, 1" }), pedir = () => a.n.post("/v1/autonomo/camiseta", { tamanho: "M", modo: "retirada" });
  const dica = () => a.n.post("/v1/comunidade/dicas", { texto: "Chegue dez minutos antes." }), d = ok(await dica(), 201); ok(await pedir(), 201);
  await trocarRegras({ CAMISETA_LIGADA: false, COMUNIDADE_LIGADA: false, ANTECIPACAO_LIGADA: false, TURMAS_LIGADAS: false, SEGURO_LIGADO: false, VIDA_LIGADA: true });
  const { regras } = ok(await a.n.get("/v1/config")); assert.deepEqual([regras.SHIRT, regras.COMMUNITY, regras.ADVANCE, regras.CLASSES, regras.INSURANCE, regras.LIFE, regras.COURSES], [false, false, false, false, false, true, true]);
  assert.ok(ok(await a.n.get("/v1/autonomo/camiseta"))); assert.ok((await a.n.delete("/v1/autonomo/camiseta")).status < 300); nega(await pedir(), 422, "modulo-desligado"); nega(await dica(), 422, "modulo-desligado");
  assert.equal((await a.n.delete(`/v1/comunidade/dicas/${d.id}`)).status, 204);
  nega(await a.n.get("/v1/autonomo/antecipacoes/previa"), 422, "modulo-desligado"); nega(await a.n.post("/v1/autonomo/antecipacoes", {}), 422, "modulo-desligado");
  nega(await a.n.post(`/v1/cursos/turmas/${randomUUID()}/inscricao`), 422, "modulo-desligado"); ok(await a.n.get("/v1/vida/hoje"));
  await trocarRegras({ CAMISETA_LIGADA: true }); ok(await pedir(), 201);
});
test("seguro desligado: quem já tinha missão ainda registra; quem não tinha, não", async () => {
  const c = await cena(), a = await novoAutonomo(), em = () => c.missao({ emHoras: -1, pessoas: [[a.conta, "presente"]] });
  const antiga = await em(); await trocarRegras({ SEGURO_LIGADO: false }); const nova = await em();
  const registrar = (missao) => a.n.post("/v1/seguro/pedidos", { missao, lugar: "loja", dia: diaEm(agora()), texto: "Escorreguei perto do caixa." });
  ok(await registrar(antiga.id), 201); nega(await registrar(nova.id), 422, "modulo-desligado"); nega(await registrar(null), 422, "modulo-desligado");
});
test("cursos só desligam quando nenhuma função ligada nem missão aberta pede curso", async () => {
  const c = await cena(), { n } = await novaEquipe(), ver = async () => ok(await n.get(REGRAS)), previa = (valores) => n.post(`${REGRAS}/previa`, { valores: { CURSOS_LIGADOS: false, ...valores } });
  nega(await previa({}), 400, "curso-pedido");
  const FUNCOES = (await ver()).funcoes.map(({ curso, ...f }) => f); await c.missao({ emHoras: 30, exige: { rating: 0, trainings: ["higiene"] } });
  assert.match(nega(await previa({ FUNCOES }), 400, "curso-pedido").message, /1 missão aberta/);
  await M.Missao.update({ canceladaEm: agora() }, { where: {} }); ok(await previa({ FUNCOES }));
});
test("dinheiro automático: só o dono troca, com a senha; ligar e descontar da pessoa ainda são recusados", async () => {
  const [comum, dono] = [await novaEquipe(), await novaEquipe({ dono: true })]; for (const x of [comum, dono]) await x.conta.update({ senhaHash: await guardarSenha(SENHA) });
  const salvar = async (x, valores, extra) => x.n.post(REGRAS, { base: await M.RegraVersao.max("versao"), valores, motivo: MOTIVO, ...extra });
  nega(await salvar(dono, { GATEWAY_TESTE_VALE_H: 48 }), 422, "pede-senha"); nega(await salvar(comum, { GATEWAY_TESTE_VALE_H: 48 }, { senha: SENHA }), 403, "so-o-dono");
  assert.equal(regra.GATEWAY_TESTE_VALE_H, 24); ok(await salvar(dono, { GATEWAY_TESTE_VALE_H: 48 }, { senha: SENHA }), 201); assert.equal(regra.GATEWAY_TESTE_VALE_H, 48);
  for (const ruim of [{ GATEWAY_TESTE_VALE_H: 169 }, { GATEWAY_ANTIGA_DIAS: 29 }, { GATEWAY_AVISA_DIAS: [30, 1] }]) assert.equal((await salvar(dono, ruim, { senha: SENHA })).status, 400);
  assert.ok(nega(await salvar(dono, { MODO_FINANCEIRO: "automatico" }, { senha: SENHA }), 422, "falta-para-ativar").falta.length);
  nega(await salvar(dono, { COBRANCA_TAXA: "desconto_trabalhador" }, { senha: SENHA }), 422, "nao-liberado");
  ok(await salvar(comum, { LIMITE_AVISO_PCT: 70 }), 201);
  assert.equal(ok(await comum.n.get(REGRAS)).regras.filter((r) => r.soDono).length, 8); assert.doesNotMatch(JSON.stringify(ok(await comum.n.get("/v1/config"))), /MONEY_MODE|GATEWAY/);
});
test("razão social nova pede novo aceite só quando a regra do dia da troca manda", async () => {
  const { n } = await novaEquipe(), versao = async () => ok(await n.get("/v1/config")).legal.versao, inicial = await versao();
  const { versao: base, valor } = ok(await n.get("/v1/equipe/conteudos/empresa")), trocar = (b, razao) => M.ConteudoVersao.create({ versao: b, chave: "empresa", valor: { ...valor, razao }, mudancas: [], inicial: false, motivo: MOTIVO, em: agora() });
  assert.ok(base); const proxima = async () => (await M.ConteudoVersao.max("versao")) + 1; const { atualizar } = await import("../../../src/features/conteudo/conteudo-atual.service.js");
  await trocarRegras({ TROCA_EMPRESA_PEDE_ACEITE: false }); await trocar(await proxima(), "Um Ltda"); await atualizar(); assert.equal(await versao(), inicial);
  await trocarRegras({ TROCA_EMPRESA_PEDE_ACEITE: true }); assert.equal(await versao(), inicial, "ligar depois não alcança a troca antiga");
  const v = await proxima(); await trocar(v, "Dois Ltda"); await atualizar(); assert.equal(await versao(), `${inicial}-${v}`);
});
test("regra em lista: volta igual ao que foi salvo, e vazia, repetida ou com texto é recusada", async () => {
  const { n, conta } = await novaEquipe({ dono: true }); await conta.update({ senhaHash: await guardarSenha(SENHA) });
  const salvar = async (valores) => n.post(REGRAS, { valores, motivo: MOTIVO, senha: SENHA, base: ok(await n.get(REGRAS)).versao });
  const listas = Object.keys(LIMITES).filter((r) => LIMITES[r].lista); assert.ok(listas.length >= 9);
  for (const nome of listas) {
    const antes = regra[nome], outra = antes.map((v, i) => (i === antes.length - 1 ? v - LIMITES[nome].passo : v));
    ok(await salvar({ [nome]: outra }), 201); assert.deepEqual(regra[nome], outra, nome);
    const { valores } = await M.RegraVersao.findOne({ order: [["versao", "DESC"]] }); assert.deepEqual(valores[nome], outra, nome);
    const ruins = [[], "", [...outra.slice(1), "10"], [null, ...outra.slice(1)]]; if (LIMITES[nome].crescente) ruins.push([outra[0], outra[0], ...outra.slice(2)]);
    for (const ruim of ruins) nega(await salvar({ [nome]: ruim }), 400, "dado-invalido");
  }
});
test("aviso atrasado: vale o prazo do painel, e o que só serve na hora continua com o dele", async () => {
  const de = (horas, tipo = "pix") => ({ tipo, em: new Date(agora() - horas * H) });
  assert.deepEqual([velho("autonomo", de(23)), velho("autonomo", de(25))], [false, true]); await trocarRegras({ AVISO_VALE_H: 48 });
  assert.deepEqual([velho("autonomo", de(47)), velho("autonomo", de(49)), velho("autonomo", de(3, "maisTempo"))], [false, true, true]);
});
