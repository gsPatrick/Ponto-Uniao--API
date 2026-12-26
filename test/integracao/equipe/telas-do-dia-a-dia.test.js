/** O que as páginas do dia a dia do admin mostram e a API não dizia: cadastros, documentos, verificação, missões, casos, suporte, notas e camisetas. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";
import { mandarCarteira } from "../../apoio/turmas.js";

const E = "/v1/equipe", H = 36e5, ha = (h) => new Date(+agora() - h * H), MOTIVO = "Os registros confirmam o horário";
before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 500)); return r.corpo; };
const arquivo = (contaId, papel) => M.Arquivo.create({ contaId, papel, mime: "image/webp", tamanho: 10, situacao: "pronto" });
const criarConta = (tipo) => M.Conta.create({ tipo, email: `${randomUUID()}@exemplo.com`, senhaHash: "x", emailConfirmadoEm: agora() });
async function cadastro(tipo, dados, extra = {}) {
  const conta = await criarConta(tipo === "empresa" ? "gestor" : "autonomo");
  return M.Cadastro.create({ contaId: conta.id, tipo, status: "analise", enviadoEm: ha(5), dados, ...extra });
}

test("Cadastros: cidade, funções, arquivos que chegaram e procurador; os decididos em uma lista só, com busca", async () => {
  const { n } = await novaEquipe(), ver = async (q) => ok(await n.get(`${E}/cadastros?${q}`));
  const a = await cadastro("autonomo", { nome: "José Ávila", cidade: "Canoas", uf: "RS", funcoes: ["caixa"] }); for (const p of ["frente", "verso", "selfie"]) await arquivo(a.contaId, p);
  await cadastro("empresa", { nome: "Sol", cidade: "Canoas", uf: "RS", vinculo: "procurador" }, { cnpj: "11222333000181", enviadoEm: ha(2) });
  const r = await ver("situacao=analise"); assert.deepEqual([r.total, r.proximo, r.itens.map((i) => i.nome)], [2, null, ["José Ávila", "Sol"]]);
  assert.deepEqual([r.itens[0].cidade, r.itens[0].funcoes, r.itens[0].docs.map(([p]) => p).sort(), r.itens[0].procurador, r.itens[0].foto], ["Canoas, RS", ["caixa"], ["frente", "selfie", "verso"], false, ""]); assert.ok(r.itens[0].docs.every(([, nome]) => nome.length > 3));
  assert.deepEqual([r.itens[1].procurador, r.itens[1].docs], [true, []]); assert.ok("responderAte" in r.itens[0]);
  await cadastro("autonomo", { nome: "Bia" }, { status: "recusado", motivo: "O documento é de outra pessoa", decididoEm: ha(3) }); await cadastro("autonomo", { nome: "Caio" }, { status: "aprovado", decididoEm: ha(1) }); await cadastro("autonomo", { nome: "Duda" }, { status: "recusado", revisao: true, motivo: "x", decididoEm: ha(9) });
  const dentro = await novoAutonomo({ nome: "Eva São" }); await M.Cadastro.create({ contaId: dentro.conta.id, tipo: "autonomo", status: "concluido", enviadoEm: ha(20), decididoEm: ha(2), dados: {} });
  const d = await ver("situacao=decididos"); assert.deepEqual(d.itens.map((i) => i.nome), ["Caio", "Eva São", "Bia"], "do último ao primeiro; quem pediu revisão ainda espera"); assert.equal(d.itens[2].motivo, "O documento é de outra pessoa"); assert.ok(d.itens.every((i) => i.decididoEm));
  const primeira = await ver("situacao=decididos&limite=2"); assert.deepEqual((await ver(`situacao=decididos&limite=2&cursor=${primeira.proximo}`)).itens.map((i) => i.nome), ["Bia"], "cursor segue como nas outras listas");
  assert.equal((await ver("situacao=decididos&busca=sao")).total, 1); assert.equal((await ver("situacao=analise&busca=jose avila")).total, 1); assert.equal((await ver("situacao=analise&busca=ninguem")).total, 0); assert.equal((await ver("situacao=analise&limite=1")).proximo, "2");
});

test("Documentos: a aba Conferidos diz o resultado e o dia, e a busca acha pessoa e empresa", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo({ nome: "Ana Paiva" }), l = await novaEmpresa({ nome: "Sol" }), ver = async (q) => ok(await n.get(`${E}/documentos?${q}`));
  const doc = async (contaId, tipo) => M.Documento.create({ contaId, tipo, arquivoId: (await arquivo(contaId, `doc:${tipo}`)).id, situacao: "analise", pedido: false, motivo: "", enviadoEm: ha(4) });
  const d1 = await doc(a.conta.id, "endereco"), d2 = await doc(l.conta.id, "contrato-social"); assert.equal((await ver("situacao=analise&busca=paiva")).total, 1); assert.equal((await ver("situacao=analise&busca=sol")).total, 1);
  assert.deepEqual(new Map((await ver("situacao=analise")).itens.map((i) => [i.conta, [i.resultado, i.decididoEm, i.suspeita]])), new Map([[a.conta.id, ["", null, false]], [l.conta.id, ["", null, false]]]));
  ok(await n.post(`${E}/documentos/${d1.id}/decisao`, { decisao: "aprovar" })); ok(await n.post(`${E}/documentos/${d2.id}/decisao`, { decisao: "recusar", recusa: "suspeita", nota: "As datas não batem com o contrato" }));
  const r = await ver("situacao=decididos"); assert.deepEqual(new Map(r.itens.map((i) => [i.id, [i.resultado, i.suspeita, !!i.decididoEm]])), new Map([[d1.id, ["aprovar", false, true]], [d2.id, ["recusar", true, true]]]));
  ok(await n.post(`${E}/contas/${a.conta.id}/documentos`, { documento: "endereco", motivo: "O documento que temos venceu" }), 200); assert.equal((await ver("situacao=decididos")).total, 1, "pedido de novo, ainda sem envio: não é um conferido");
  assert.deepEqual([(await ver(`situacao=todos&conta=${l.empresa.id}`)).itens.map((i) => i.id), (await ver(`situacao=todos&conta=${a.conta.id}`)).itens.map((i) => i.id), (await ver(`situacao=todos&conta=${randomUUID()}`)).total], [[d2.id], [d1.id], 0], "a ficha manda só o id: pessoa ou empresa");
  const [al] = ok(await n.get(`${E}/alertas?situacao=aberto`)).itens; assert.equal(al.arquivo.id, d2.arquivoId); assert.deepEqual([al.anterior, al.funcoes, al.foto], [null, [], ""]);
  ok(await n.post(`${E}/alertas/${al.id}/decisao`, { decisao: "confirmar", nota: "Não respondeu ao nosso contato" })); assert.equal(ok(await n.get(`${E}/alertas?situacao=decididos`)).total, 1);
});

test("Carteiras: respondidas juntas, prazo igual ao da agenda, busca, e o alerta com as funções e a carteira de antes", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo({ nome: "Ana Paiva" }), ver = async (q) => ok(await n.get(`${E}/carteiras?${q}`)), uma = async () => (await ver("situacao=analise&busca=ana")).itens[0];
  await mandarCarteira(a, ["caixa"]); let c = await uma(); const [linha] = ok(await n.get(`${E}/agenda`)).itens.filter((i) => i.fila === "carteiras"); assert.equal(c.responderAte, linha.prazo); assert.deepEqual([c.foto, c.suspeita], ["", false]);
  ok(await n.post(`${E}/carteiras/${c.id}/decisao`, { decisao: "aceitar" })); await mandarCarteira(a, ["caixa"]); c = await uma(); assert.ok(c.anterior);
  ok(await n.post(`${E}/carteiras/${c.id}/decisao`, { decisao: "recusar", recusa: "suspeita", nota: "As datas não batem com o contrato" }));
  const r = await ver("situacao=respondidas"); assert.deepEqual([r.total, r.itens.find((i) => i.id === c.id).suspeita], [2, true]);
  const [al] = ok(await n.get(`${E}/alertas?situacao=aberto`)).itens; assert.deepEqual(al.funcoes, ["caixa"]); assert.ok(al.arquivo.endereco && al.anterior.arquivo.endereco && al.anterior.em);
});

test("Missões: cada uma em uma aba, com taxa, busca pela função e o resumo do filtro inteiro igual ao do Início", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), [u] = l.unidades, [a, b] = [await novoAutonomo({ nome: "Ana" }), await novoAutonomo({ nome: "Bia" })], nova = (emHoras, extra) => novaMissao({ empresa: l.empresa, unidade: u, emHoras, taxaPct: 10, ...extra });
  const agoraMesmo = await nova(-1, { pessoas: [[a.conta, "confirmada"], [b.conta, "presente", { entradaEm: ha(1) }]] }), longe = await nova(72, { vagas: 3, funcao: "limpeza", pessoas: [[a.conta, "reservada"]] }), velha = await nova(-72, { pessoas: [[a.conta, "falta", { faltaEm: ha(60) }]] }), fora = await nova(48, { canceladaEm: agora() });
  const ver = async (quando, mais = "") => ok(await n.get(`${E}/missoes?quando=${quando}&resumo=true${mais}`)), ids = (r) => r.itens.map((i) => i.id).sort();
  const hoje = await ver(agoraMesmo.dia === diaEm(agora()) ? "hoje" : "passadas"); assert.ok(ids(hoje).includes(agoraMesmo.id)); assert.deepEqual(ids(await ver("depois")), [longe.id]);
  const p = await ver("passadas"); assert.ok([velha.id, fora.id].every((id) => ids(p).includes(id))); assert.deepEqual([p.resumo.faltas, p.resumo.canceladas, p.resumo.totalDeFaltas], [1, 1, 1]);
  const d = await ver("depois"); assert.deepEqual([d.resumo.abertas, d.resumo.lugares, d.itens[0].taxa], [1, 2, 10]); assert.equal(ok(await n.get(`${E}/missoes?quando=proximas`)).resumo, undefined);
  const t = await ver("todas"), inicio = ok(await n.get(`${E}/painel`)); assert.equal(t.resumo.todas, 4); assert.equal(t.resumo.pessoasSemCheckin, 1); assert.match(JSON.stringify(inicio), /"pessoas":1/);
  assert.equal((await ver("todas", "&comFalta=true")).total, 1); assert.equal((await ver("todas", "&busca=limpeza")).total, 1); assert.equal((await ver("todas", "&busca=ana sol")).total, 3);
  assert.deepEqual(t.itens.find((i) => i.id === agoraMesmo.id).equipe.map((p) => [p.conta, p.status]), [[a.conta.id, "confirmada"], [b.conta.id, "presente"]], "quem está na missão, em ordem de nome");
  assert.deepEqual(t.itens.map((i) => [!!i.publicadaEm, !!i.cancelamento, "ultimaReservaEm" in i]).sort(), [[true, false, true], [true, false, true], [true, false, true], [true, true, true]].sort());
  const um = ok(await n.get(`${E}/missoes/${agoraMesmo.id}`)); assert.deepEqual([um.taxa, um.chegaram, um.semCheckin.map((x) => x.nome), um.notaContestada], [10, 1, ["Ana"], null]); assert.ok(um.publicadaEm); assert.ok("ultimaReservaEm" in um);
});

test("Para decidir: faltas recentes, suspensão que corre, taxa e os dois lados também depois de decidido", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), [u] = l.unidades, a = await novoAutonomo({ nome: "Ana" });
  const acerto = { stage: "revisao", from: "09:00", to: "13:00", hours: 4, text: "Cheguei no horário", offer: { to: "12:00", hours: 3, text: "Saiu antes" } }, m = await novaMissao({ empresa: l.empresa, unidade: u, emHoras: -30, taxaPct: 10, pessoas: [[a.conta, "analise", { acerto }]] });
  const [h] = ok(await n.get(`${E}/missoes/horas`)).itens; assert.deepEqual([h.mission.taxa, h.foto], [10, ""]); ok(await n.post(`${E}/missoes/horas/${h.id}/decisao`, { decisao: "loja", motivo: MOTIVO }));
  const [d] = ok(await n.get(`${E}/missoes/decididos?tipo=horas`)).itens; assert.deepEqual([d.horas, d.caso.text, d.caso.offer.text, d.mission.id, d.mission.taxa], [{ from: "09:00", to: "12:00", hours: 3 }, "Cheguei no horário", "Saiu antes", m.id, 10]);
  const falta = async (emHoras, faltaEm) => { const x = await novaMissao({ empresa: l.empresa, unidade: u, emHoras, pessoas: [[a.conta, "falta", { faltaEm }]] }); return M.Participacao.findOne({ where: { missaoId: x.id } }); };
  await falta(-24 * 400, ha(24 * 399)); await falta(-50, ha(46)); const p = await falta(-10, ha(6)), s = await M.Suspensao.create({ contaId: a.conta.id, participacaoId: p.id, inicioEm: ha(6), fimEm: ha(-40), desde: diaEm(ha(6)), ate: diaEm(ha(-40)), motivo: "falta", justificadaEm: agora(), justificativa: { reason: "saude", text: "Fui ao médico" } });
  const f = ok(await n.get(`${E}/missoes/faltas`)); assert.deepEqual(f.itens.map((i) => [i.vez, !!i.suspensao, i.justificativa]), [[2, true, s.id], [1, false, null], [1, false, null]], "a de mais de um ano não conta como recente");
  const [j] = ok(await n.get(`${E}/missoes/suspensoes`)).itens; assert.deepEqual([j.vez, new Date(j.suspensao.ate).getTime()], [2, s.fimEm.getTime()]); assert.equal(ok(await n.get(`${E}/missoes/faltas/${p.id}`)).valorDoLugar, 80);
  ok(await n.post(`${E}/missoes/suspensoes/${j.id}/decisao`, { decisao: "aceitar", motivo: "Problema de saúde" })); assert.equal(ok(await n.get(`${E}/missoes/decididos?tipo=suspensoes`)).itens[0].caso.text, "Fui ao médico", "a justificativa sai da suspensão, mas a tela ainda a mostra");
});

test("Suporte: hora em que chegou, quantos há de cada tipo, busca no texto, os últimos primeiro e negar que já encerra", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo({ nome: "Ana" }), pedido = (grupo, extra = {}) => M.Pedido.create({ contaId: a.conta.id, grupo, tipo: grupo, assunto: "Pagamento", texto: "O meu Pix não caiu", onde: "", dados: {}, situacao: "enviado", ...extra });
  await pedido("suporte"); await pedido("seguro"); const r1 = await pedido("suporte", { situacao: "respondido" }), rev = await pedido("conta", { tipo: "revisao" }), r2 = await pedido("suporte", { situacao: "respondido" });
  const ver = async (q) => ok(await n.get(`${E}/pedidos?${q}`)), e = await ver("situacao=esperando&grupo=suporte"); assert.deepEqual([e.total, e.grupos], [1, { suporte: 1, lgpd: 0, seguro: 1, conta: 1 }]); assert.match(e.itens[0].chegou, /^\d{4}-\d\d-\d\dT\d\d:\d\d/); assert.ok(e.itens[0].esperaDesde); assert.equal(e.itens[0].foto, "");
  assert.equal((await ver("busca=nao caiu")).total, 3); assert.deepEqual((await ver("situacao=respondidos&ordem=recentes")).itens.map((i) => i.id), [r2.id, r1.id]); assert.deepEqual((await ver("situacao=respondidos")).itens.map((i) => i.id), [r1.id, r2.id]);
  ok(await n.post(`${E}/revisoes/${rev.id}/decisao`, { aceita: false, resposta: "As regras de uso não foram seguidas", encerrar: true })); assert.equal((await rev.reload()).situacao, "encerrado");
});

test("Notas: as decididas continuam com as estrelas, o comentário e a resposta, mesmo a retirada", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), a = await novoAutonomo({ nome: "Ana" }), ids = [];
  for (const h of [-50, -100]) { const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: h, pessoas: [[a.conta, "finalizada", { notaPessoa: 2, notaPessoaTexto: "Chegou tarde", valorCentavos: 100 }]] }), p = await M.Participacao.findOne({ where: { missaoId: m.id } }); ids.push((await M.Contestacao.create({ tipo: "nota", contaId: a.conta.id, participacaoId: p.id, motivo: "Não é justa", texto: "x", situacao: "analise" })).id); }
  assert.equal(ok(await n.get(`${E}/avaliacoes`)).total, 2); for (const [i, aceita] of [[0, true], [1, false]]) ok(await n.post(`${E}/avaliacoes/${ids[i]}/decisao`, { aceita, resposta: "O registro da missão confirma" }));
  const r = ok(await n.get(`${E}/avaliacoes?situacao=decididas`)); assert.deepEqual(r.itens.map((i) => [i.id, i.situacao, i.nota, i.resposta, !!i.respondidaEm]), [[ids[1], "negada", { stars: 2, text: "Chegou tarde" }, "O registro da missão confirma", true], [ids[0], "aceita", { stars: 2, text: "Chegou tarde" }, "O registro da missão confirma", true]]);
  assert.equal(ok(await n.get(`${E}/avaliacoes`)).total, 0); assert.equal(ok(await n.get(`${E}/avaliacoes?situacao=decididas&busca=ana`)).total, 2); assert.equal(ok(await n.get(`${E}/avaliacoes?situacao=decididas&busca=ninguem`)).total, 0);
});

test("Camisetas: quantas em cada etapa, busca, e várias de uma vez sem parar na que outra pessoa já mudou", async () => {
  const { n } = await novaEquipe(), ids = []; for (const nome of ["Ana", "Bia", "Caio"]) ids.push((await M.Camiseta.create({ contaId: (await novoAutonomo({ nome })).conta.id, tamanho: "M", modo: "retirada", estado: "pedida" })).id);
  const ver = async (q) => ok(await n.get(`${E}/camisetas?${q}`)); let r = await ver("estado=pedida&busca=bia"); assert.deepEqual([r.total, r.estados.pedida, r.itens[0].foto], [1, 3, ""]); assert.ok(r.itens[0].pedidaEm);
  ok(await n.patch(`${E}/camisetas/${ids[2]}`, { estado: "separada" })); const v = ok(await n.post(`${E}/camisetas/etapa`, { camisetas: [...ids, randomUUID()], estado: "separada" }));
  assert.deepEqual(v.feitas, ids.slice(0, 2)); assert.deepEqual(v.falhas.map((f) => f.motivo), ["etapa", "nao-existe"]); r = await ver("estado=separada"); assert.deepEqual([r.estados.pedida, r.estados.separada], [0, 3]);
  assert.equal(r.total, ok(await n.get(`${E}/filas`)).filas.camisetas.quantos); assert.equal((await n.post(`${E}/camisetas/etapa`, { camisetas: [], estado: "separada" })).status, 400);
});
