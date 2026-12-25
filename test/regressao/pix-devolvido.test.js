/** O Pix que volta depois de pago, no automático: por aviso, pela procura diária ou pela mão da equipe. O valor volta uma vez só, e o livro fecha no centavo. */
import "../apoio/modo-manual.js";
import "../apoio/api-publica.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { caixa } from "../../src/features/equipe-dinheiro/equipe-caixa.service.js";
import { fecharRepasses } from "../../src/features/ganhos/repasse-semanal.service.js";
import { separarComissao } from "../../src/features/gateway/comissao.service.js";
import { conferirTodoDia, contaDoAutomatico } from "../../src/features/gateway/conferencia.service.js";
import { tratarAvisos } from "../../src/features/pagamentos/avisos-tratar.service.js";
import { conferirPendentes } from "../../src/features/pagamentos/conferir.service.js";
import { procurarDevolvidos } from "../../src/features/pagamentos/devolucao.service.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { lancar, partesDoSaldo } from "../../src/features/saldo/saldo-lancar.service.js";
import { idEnvioDe, txidDe } from "../../src/providers/pagamentos/efi/ids.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { cifrarTexto, guardarSenha } from "../../src/utils/cripto.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm, instante, mesDe } from "../../src/utils/tempo.js";
import { enderecoDoAviso, ligar, novaCredencial, subirGateway, voltar, zerarGateway } from "../apoio/gateway.js";
import { SENHA, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, navegador, subir } from "../apoio/index.js";

const MIN = 6e4, HORA = 60 * MIN, DIA = 24 * HORA, tx = (fn) => M.sequelize.transaction(fn), G = "/v1/equipe/gateway";
let f, hash, n, l, u, cred;
before(async () => { await subir(); hash = await guardarSenha(SENHA); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => {
  adiantar(0); await limpar(); await zerarGateway(f); f.saldo = "0.00"; await M.sequelize.query("TRUNCATE credenciais_gateway CASCADE");
  cred = await novaCredencial(f, { valoresCifrados: cifrarTexto(JSON.stringify({ ...f.credencial, chaveComissao: "11222333000181" })), finais: { chavePix: "•••", chaveComissao: "•••" } });
  const d = await novaEquipe({ dono: true }); await d.conta.update({ senhaHash: hash }); n = d.n; l = await novaEmpresa(); [u] = l.unidades; await ligar();
});
/** Missão de R$ 80,00 paga do saldo e confirmada. */
async function trabalhou(modo, a, emHoras = -30) {
  const p = a ?? await novoAutonomo(), m = await novaMissao({ empresa: l.empresa, unidade: u, emHoras, pagaAntes: true, vagas: 1, taxaPct: 10, modo, pessoas: [[p.conta, "presente"]] });
  await tx(async (t) => { await lancar({ unidadeId: u.id, tipo: "recarga", centavos: 8800, texto: "Pix", chave: randomUUID(), modo }, t); await lancar({ unidadeId: u.id, tipo: "missao", centavos: -8800, texto: "Missão", chave: `missao:${m.id}`, missaoId: m.id }, t); });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, p.conta.id), 240, { por: l.conta.id, acao: "horas" }, t)); p.missoes = [...(p.missoes ?? []), m.id]; return p;
}
const noRepasse = async () => { adiantar(instante(proximoRepasse(diaEm(agora())), 12 * 60) - agora()); await fecharRepasses(); adiantar(5 * MIN); await conferirPendentes(); };
const antecipar = async (a) => { const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: a.missoes }); assert(r.status < 300, JSON.stringify(r.corpo)); return r.corpo; };
const pixDo = (a) => M.Repasse.findOne({ where: { contaId: a.conta.id }, order: [["criadoEm", "DESC"]] });
const devolucao = (valor, i = 1, status = "DEVOLVIDO") => ({ id: `d${i}`, rtrId: `D${i}abc`, valor, status, natureza: "ORIGINAL" });
/** O banco devolveu. `naConsulta`: a consulta à Efí mostra o valor; a documentação não diz se mostra. */
const voltou = (r, lista, naConsulta = true) => { if (naConsulta) f.envios.get(idEnvioDe(r.idExterno)).devolucoes = lista; };
async function avisar(r, lista, { soFim = false } = {}) {
  const id = idEnvioDe(r.idExterno), corpo = { pix: [{ endToEndId: `E${id}`, valor: "80.00", devolucoes: lista, ...(!soFim && { gnExtras: { idEnvio: id } }) }] };
  assert.equal((await navegador().post(enderecoDoAviso(f, cred), corpo)).status, 200); await tratarAvisos();
}
const devolvido = (id, corpo) => n.post(`/v1/equipe/dinheiro/repasses/${id}/devolvido`, { motivo: "Conta encerrada", ...corpo });
const ganhos = async (a) => (await a.n.get("/v1/autonomo/ganhos")).corpo;
const avisos = (a) => M.Evento.count({ where: { contaId: a.conta.id, tipo: "pixVoltou" } });
async function fecha(quando) {
  for (const modo of ["manual", "automatico"]) {
    const [[v]] = await M.sequelize.query(`SELECT (SELECT coalesce(sum(centavos), 0) FROM movimentos WHERE modo = :modo AND tipo IN ('recarga','passagem','ajuste'))::bigint AS entrou, (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE modo = :modo AND situacao = 'pago')::bigint AS pagos,
      (SELECT coalesce(sum(taxa_centavos), 0) FROM repasses WHERE modo = :modo AND situacao <> 'falhou')::bigint AS adiantar, (SELECT coalesce(sum(round(p.valor_centavos * m.taxa_pct / 100)), 0) FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.modo = :modo AND p.horas_ok_em IS NOT NULL)::bigint AS taxa`, { replacements: { modo } });
    assert.equal(v.entrou - Math.round((await caixa([modo])).naoESeu * 100) - v.pagos - v.adiantar - v.taxa, 0, `${quando}: ${modo}`);
  }
}

test("a Efí avisa que voltou tudo: sai de Recebido, volta para receber, e a pessoa é avisada uma vez, mesmo com o aviso repetido", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a), lista = [devolucao("80.00")]; assert.equal(r.situacao, "pago"); assert.equal((await ganhos(a)).received.total, 80);
  voltou(r, lista); await avisar(r, lista); await avisar(r, lista); await avisar(r, lista); await procurarDevolvidos();
  await r.reload(); assert.deepEqual([r.situacao, r.devolvidoCentavos], ["falhou", 8000]); const g = await ganhos(a); assert.deepEqual([g.received.total, g.ready], [0, 80]); assert.equal(await avisos(a), 1); assert.equal(await M.Ganho.count(), 1);
  assert.equal(await M.Auditoria.count({ where: { acao: "pix.devolvido", alvo: r.id } }), 1); await fecha("depois da devolução");
  await noRepasse(); assert.deepEqual(f.debitos.map((d) => d.valor), ["80.00", "80.00"], "sai de novo uma vez"); assert.equal((await ganhos(a)).received.total, 80); await fecha("pago de novo");
});
test("reenviar depois da devolução: a Efí ainda diz que o antigo foi pago, e mesmo assim sai um novo, uma vez", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a), antigo = r.idExterno; voltou(r, [devolucao("80.00")]); await avisar(r, [devolucao("80.00")]);
  const rs = await Promise.all([1, 2].map(() => n.post(`/v1/equipe/dinheiro/repasses/${r.id}/reenviar`, {}))); assert.equal(rs.filter((x) => x.status === 200).length, 1, JSON.stringify(rs.map((x) => x.corpo))); await conferirPendentes();
  await r.reload(); assert.notEqual(r.idExterno, antigo); assert.deepEqual([r.situacao, r.devolvidoCentavos, f.debitos.length], ["pago", 0, 2]); await procurarDevolvidos(); assert.equal((await r.reload()).situacao, "pago"); await fecha("reenviado");
});
test("volta uma parte, depois o resto: cada parte volta uma vez, e a missão não aparece como paga em dobro", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a); let lista = [devolucao("30.00")]; voltou(r, lista); await avisar(r, lista); await avisar(r, lista);
  await r.reload(); assert.deepEqual([r.situacao, r.centavos, r.devolvidoCentavos], ["pago", 5000, 3000]); let g = await ganhos(a); assert.deepEqual([g.received.total, g.ready, g.items.length], [50, 30, 1]); assert.equal(g.items[0].mission, a.missoes[0]); assert.notEqual(g.items[0].key, a.missoes[0]); await fecha("uma parte");
  lista = [devolucao("30.00"), devolucao("50.00", 2), devolucao("9.00", 3, "NAO_REALIZADO")]; voltou(r, lista); await avisar(r, lista); await r.reload(); assert.deepEqual([r.situacao, r.devolvidoCentavos], ["falhou", 8000]); g = await ganhos(a); assert.deepEqual([g.received.total, g.ready], [0, 80]); assert.equal(await avisos(a), 2); await fecha("tudo");
  await noRepasse(); assert.equal(f.debitos.at(-1).valor, "80.00"); assert.equal((await ganhos(a)).received.total, 80); await fecha("pago outra vez");
});
test("antecipação devolvida: inteira, a taxa volta toda, como no manual; em parte, volta na proporção", async () => {
  for (const [volta, situacao, taxa, pronto] of [["tudo", "falhou", null, 80], ["metade", "pago", 0.5, 40]]) {
    const a = await trabalhou("automatico"); await antecipar(a); adiantar(5 * MIN); await conferirPendentes(); const r = await pixDo(a), antes = r.taxaCentavos; assert(antes > 0); assert.equal(r.situacao, "pago");
    const lista = [devolucao(((volta === "tudo" ? r.centavos : r.centavos / 2) / 100).toFixed(2), a.missoes[0].slice(0, 4))]; voltou(r, lista); await avisar(r, lista); await r.reload();
    assert.equal(r.situacao, situacao, volta); if (taxa) assert.equal(r.taxaCentavos, antes * taxa); assert.equal((await ganhos(a)).ready, pronto); await fecha(volta);
  }
});
test("a parte que voltou pode ser antecipada pela missão, e ninguém recebe mais do que trabalhou", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a), lista = [devolucao("30.00")]; voltou(r, lista); await avisar(r, lista);
  const p = await antecipar(a); assert.equal(p.total + p.fee, 30); assert.equal((await a.n.post("/v1/autonomo/antecipacoes", { missoes: a.missoes })).corpo.error, "ja-paga"); await fecha("antecipada");
  const h = (await a.n.get("/v1/autonomo/missoes/historico")).corpo; if (h.itens) assert.equal(h.itens.filter((x) => x.id === a.missoes[0]).length, 1);
});
test("a consulta não mostra o valor: nada muda sozinho, os donos sabem uma vez, e a comissão e a passagem esperam a equipe", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a), lista = [devolucao("80.00")]; await avisar(r, lista); await avisar(r, lista); await r.reload();
  assert.equal(r.situacao, "pago"); assert(r.devolucaoAConferirEm); assert.equal((await ganhos(a)).received.total, 80); assert.equal(await avisos(a), 0); f.saldo = "88.00"; assert.equal((await n.get(`${G}/conferencia`)).corpo.devolucoes, 1); assert.equal((await separarComissao()).feita, false);
  await tx((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1000, texto: "x", chave: randomUUID(), modo: "manual" }, t)); assert.equal((await n.post(`${G}/passagem`, { senha: SENHA, total: 10 })).corpo.error, "pix-devolvido");
  const x = await devolvido(r.id); assert.equal(x.status, 200, JSON.stringify(x.corpo)); assert.deepEqual([x.corpo.situacao, x.corpo.voltou, x.corpo.repetido], ["falhou", 80, false]); assert.equal((await devolvido(r.id)).corpo.repetido, true);
  await avisar(r, lista); await r.reload(); assert.equal(r.devolucaoAConferirEm, null); assert.equal(await avisos(a), 1); assert.equal((await n.get(`${G}/conferencia`)).corpo.devolucoes, 0); assert.equal((await separarComissao()).feita, true); await fecha("pela equipe");
});
test("o aviso vem só com o código do banco, e até antes do aviso de pagamento: acha o Pix certo", async () => {
  f.resultado = () => "EM_PROCESSAMENTO"; const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a), lista = [devolucao("80.00")]; assert.equal(r.situacao, "enviando");
  Object.assign(f.envios.get(idEnvioDe(r.idExterno)), { status: "REALIZADO", devolucoes: lista }); await avisar(r, lista, { soFim: true }); assert.equal((await r.reload()).situacao, "enviando");
  f.envios.get(idEnvioDe(r.idExterno)).devolucoes = undefined; adiantar(6 * MIN); await conferirPendentes(); assert.equal((await r.reload()).situacao, "pago");
  voltou(r, lista); adiantar(20 * MIN); await tratarAvisos(); assert.equal((await r.reload()).situacao, "falhou"); await fecha("só o código");
});
test("sem aviso nenhum: a procura diária acha, uma vez, e não pergunta de novo no mesmo dia", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a); await r.update({ pagoEm: agora() }); assert.deepEqual(await procurarDevolvidos(), { vistos: 1, falhas: 0 }); assert.equal((await procurarDevolvidos()).vistos, 0);
  voltou(r, [devolucao("80.00")]); adiantar(DIA); assert.equal((await procurarDevolvidos()).vistos, 1); await r.reload(); assert.equal(r.situacao, "falhou"); assert.equal(await avisos(a), 1); await fecha("pela procura");
  await noRepasse(); await M.Repasse.update({ pagoEm: new Date(agora() - 10 * DIA), devolucaoVistaEm: agora() }, { where: { situacao: "pago" } }); adiantar(DIA); assert.equal((await procurarDevolvidos()).vistos, 0, "depois da primeira semana, uma vez por semana"); adiantar(6 * DIA); assert.equal((await procurarDevolvidos()).vistos, 1);
});
test("depois de voltar para o manual: a devolução é registrada, e a parte do automático continua sendo dela", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); await voltar(); const r = await pixDo(a), lista = [devolucao("30.00")]; voltou(r, lista); await avisar(r, lista);
  assert.deepEqual((await M.Ganho.findAll({ order: ["centavos"] })).map((g) => [g.modo, g.centavos]), [["automatico", 3000], ["automatico", 5000]]); const x = await devolvido(r.id, { valor: 80 }); assert.equal(x.corpo.situacao, "falhou", JSON.stringify(x.corpo)); await fecha("no manual"); await noRepasse(); assert.equal(f.debitos.at(-1).valor, "80.00"); await fecha("pago pela Efí");
});
test("aviso, procura e equipe no mesmo instante: um registro só", async () => {
  for (const valor of ["80.00", "30.00"]) {
    const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a), lista = [devolucao(valor)]; voltou(r, lista);
    await Promise.all([avisar(r, lista), procurarDevolvidos(), devolvido(r.id, { valor: Number(valor) }), devolvido(r.id, { valor: Number(valor) })]); await r.reload();
    assert.equal(r.devolvidoCentavos, Number(valor) * 100); assert.equal((await ganhos(a)).ready, Number(valor)); assert.equal(await avisos(a), 1); assert.equal(await M.Auditoria.count({ where: { acao: "pix.devolvido", alvo: r.id } }), 1); await fecha(valor);
  }
});
test("virada do mês: pago em um mês e devolvido no outro, sai do mês em que tinha entrado", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a), mes = mesDe(diaEm(r.pagoEm)); adiantar(32 * DIA); assert.notEqual(mesDe(diaEm(agora())), mes); assert.equal((await ganhos(a)).received.total, 80);
  const lista = [devolucao("30.00")]; voltou(r, lista); await avisar(r, lista); const x = (await a.n.get("/v1/autonomo/ganhos/extrato")).corpo, p = x.itens.find((i) => i.id === r.id); assert.equal(p.total, 50); assert.equal(mesDe(p.paidOn), mes); await fecha("outro mês");
});
test("a equipe diz o valor: maior que o Pix, menor que o já registrado ou sem motivo não passa; zero só fecha a conferência", async () => {
  const a = await trabalhou("automatico"); await noRepasse(); const r = await pixDo(a); assert.equal((await devolvido(r.id, { valor: 80.01 })).corpo.error, "valor"); assert.equal((await devolvido(r.id, { motivo: "x" })).status, 400);
  await avisar(r, [devolucao("30.00")]); assert.equal((await devolvido(r.id, { valor: 0 })).status, 200); await r.reload(); assert.deepEqual([r.situacao, r.devolucaoAConferirEm], ["pago", null]); assert.equal((await devolvido(r.id, { valor: 30 })).corpo.valor, 50); assert.equal((await devolvido(r.id, { valor: 20 })).corpo.error, "valor"); await fecha("à mão");
});
test("devolver a recarga: a equipe devolve na Efí e corrige o saldo; o livro e a conferência fecham", async () => {
  const p = await l.n.post("/v1/empresa/saldo/recargas", { unit: u.id, value: 500 }, { "idempotency-key": randomUUID() }), c = await M.Cobranca.findByPk(p.corpo.id); f.pagar(txidDe(c.idExterno)); f.saldo = "500.00"; adiantar(6 * MIN); await conferirPendentes(); assert.equal((await partesDoSaldo(u.id)).automatico, 50000);
  f.saldo = "300.00"; assert.equal((await n.get(`${G}/conferencia`)).corpo.falta, 200, "devolvida e ainda sem a correção, a conferência acusa"); const m = await M.Movimento.findOne({ where: { tipo: "recarga" } });
  const chave = { "idempotency-key": randomUUID() }, corrigir = () => n.post(`/v1/equipe/dinheiro/movimentos/${m.id}/corrigir`, { valor: 200, motivo: "Devolvido pela Efí" }, chave); const x = await corrigir(); assert(x.status < 300, JSON.stringify(x.corpo)); await corrigir();
  assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: 30000 }); const v = (await n.get(`${G}/conferencia`)).corpo; assert.deepEqual([v.falta, v.cobre, v.aMais], [0, true, 0]); assert.equal((await conferirTodoDia()).falta, 0); await fecha("recarga devolvida"); assert.equal((await contaDoAutomatico()).comissao, 0);
  const y = await n.post(`/v1/equipe/dinheiro/movimentos/${m.id}/corrigir`, { valor: 100, motivo: "Devolvido pela Efí" }, { "idempotency-key": randomUUID() }); assert(y.status < 300); assert.equal((await n.get(`${G}/conferencia`)).corpo.aMais, 100, "corrigida e ainda na conta"); f.saldo = "200.00"; const w = (await n.get(`${G}/conferencia`)).corpo; assert.deepEqual([w.falta, w.aMais], [0, 0]); await fecha("corrigida antes");
});
