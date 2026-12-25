/** Ligar e voltar com tudo aberto: o que nasceu de um jeito termina assim. Depois, a passagem do saldo antigo, a conferência e a comissão. */
import "../apoio/modo-manual.js";
import "../apoio/api-publica.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { caixa } from "../../src/features/equipe-dinheiro/equipe-caixa.service.js";
import { fecharRepasses } from "../../src/features/ganhos/repasse-semanal.service.js";
import { conferirComissoes, separarComissao } from "../../src/features/gateway/comissao.service.js";
import { conferirTodoDia, contaDoAutomatico } from "../../src/features/gateway/conferencia.service.js";
import { cuidarDasCredenciais } from "../../src/features/gateway/credenciais-prazo.service.js";
import { continuarSaida } from "../../src/features/pagamentos/saida.service.js";
import { conferirPendentes } from "../../src/features/pagamentos/conferir.service.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { lancar, partesDoSaldo } from "../../src/features/saldo/saldo-lancar.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { txidDe } from "../../src/providers/pagamentos/efi/ids.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { cifrarTexto, guardarSenha } from "../../src/utils/cripto.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm, instante, somarDias } from "../../src/utils/tempo.js";
import { ligar, novaCredencial, subirGateway, voltar, zerarGateway } from "../apoio/gateway.js";
import { SENHA, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

const G = "/v1/equipe/gateway", MIN = 6e4, tx = (fn) => M.sequelize.transaction(fn), COMISSAO = "11222333000181";
let f, hash, n, l, u;
before(async () => { await subir(); hash = await guardarSenha(SENHA); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => {
  await limpar(); await zerarGateway(f); f.saldo = "0.00"; await M.sequelize.query("TRUNCATE credenciais_gateway CASCADE"); await novaCredencial(f, { valoresCifrados: cifrarTexto(JSON.stringify({ ...f.credencial, chaveComissao: COMISSAO })), finais: { chavePix: "•••", chaveComissao: "•••" } });
  const d = await novaEquipe({ dono: true }); await d.conta.update({ senhaHash: hash }); n = d.n; l = await novaEmpresa(); [u] = l.unidades;
});
const por = (unidade, centavos, modo) => tx((t) => lancar({ unidadeId: unidade.id, tipo: "recarga", centavos, texto: "Pix", chave: randomUUID(), modo }, t));
const conta = (centavos) => { f.saldo = (centavos / 100).toFixed(2); };
const recarga = async (valor = 500) => { const r = await l.n.post("/v1/empresa/saldo/recargas", { unit: u.id, value: valor }, { "idempotency-key": randomUUID() }); assert(r.status < 300, JSON.stringify(r.corpo)); return M.Cobranca.findByPk(r.corpo.id); };
const publicar = async () => { const r = await l.n.post("/v1/empresa/missoes", { roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start: 8, hours: 4, seats: 1 }, { "idempotency-key": randomUUID() }); assert.equal(r.status, 201, JSON.stringify(r.corpo)); return M.Missao.findByPk(r.corpo.ids[0]); };
/** A pessoa trabalhou e a loja confirmou. `paga`: a missão também saiu do saldo, como na vida real. */
async function trabalhou(modo, a, { emHoras = -30, paga = false } = {}) {
  const p = a ?? await novoAutonomo(), m = await novaMissao({ empresa: l.empresa, unidade: u, emHoras, pagaAntes: true, vagas: 1, taxaPct: 10, modo, pessoas: [[p.conta, "presente"]] });
  if (paga) await tx((t) => lancar({ unidadeId: u.id, tipo: "missao", centavos: -8800, texto: "Missão", chave: `missao:${m.id}`, missaoId: m.id }, t));
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, p.conta.id), 240, { por: l.conta.id, acao: "horas" }, t)); p.missao = m.id; return p;
}
const noRepasse = async () => { adiantar(instante(proximoRepasse(diaEm(agora())), 12 * 60) - agora()); await fecharRepasses(); adiantar(5 * MIN); await conferirPendentes(); };
const passar = (total) => n.post(`${G}/passagem`, { senha: SENHA, total });
/** Pula para o dia seguinte ao vencimento do certificado. */
const irParaOVencimento = (c) => adiantar(+c.certificadoAte + 864e5 - agora());
const daComissao = () => f.debitos.filter((d) => d.envio.startsWith("m")), donos = (re) => enviados.filter((e) => re.test(JSON.stringify(e))).length;

test("ligar e voltar no meio: recarga, missão, ganho e Pix abertos terminam cada um do seu jeito", async () => {
  await por(u, 1e6); const [rm, mm] = [await recarga(), await publicar()], antigo = await trabalhou("manual"); assert.deepEqual([rm.modo, mm.modo], ["manual", "manual"]);
  await ligar(); assert.equal((await rm.reload()).modo, "manual"); const ra = await recarga(700); assert.deepEqual([ra.modo, ra.id !== rm.id], ["automatico", true]);
  assert.equal((await publicar()).modo, "manual", "o saldo antigo paga primeiro"); const novo = await trabalhou("automatico"); await noRepasse();
  const pix = async (a) => M.Repasse.findOne({ where: { contaId: a.conta.id } }); assert.deepEqual([(await pix(antigo)).modo, (await pix(antigo)).situacao], ["manual", "enviando"], "este a equipe faz"); assert.deepEqual([(await pix(novo)).modo, (await pix(novo)).situacao], ["automatico", "pago"]); assert.equal(f.debitos.length, 1);
  await voltar(); f.pagar(txidDe(ra.idExterno)); adiantar(90 * MIN); await conferirPendentes(); assert.equal((await partesDoSaldo(u.id)).automatico, 70000, "pago depois da volta, entra na parte dele"); assert.equal((await recarga(900)).modo, "manual");
  const tarde = await trabalhou("automatico"); await noRepasse(); assert.equal((await pix(tarde)).situacao, "pago", "sem trabalho manual para a equipe"); assert.equal((await pix(antigo)).situacao, "enviando"); assert.equal(f.debitos.length, 2);
});
test("a passagem: sem o dinheiro na conta recusa; com ele, passa tudo uma vez, e a empresa não vê diferença", async () => {
  const dois = await novaEmpresa(); await por(u, 30000); await por(dois.unidades[0], 20000); const antes = (await l.n.get("/v1/empresa/saldo")).corpo.units[0].value, linhas = (await l.n.get("/v1/empresa/saldo/movimentos")).corpo;
  assert.equal((await passar(500)).corpo.error, "modo-manual"); await ligar(); let r = await passar(500); assert.deepEqual([r.status, r.corpo.error, r.corpo.falta], [422, "falta-na-conta", 500]);
  conta(49999); assert.equal((await passar(500)).corpo.falta, 0.01); conta(50000); r = await n.get(`${G}/passagem`); assert.deepEqual([r.corpo.total, r.corpo.unidades, r.corpo.empresas, r.corpo.cobre], [500, 2, 2, true]);
  r = await passar(500); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: 30000 }); assert.deepEqual(await partesDoSaldo(dois.unidades[0].id), { manual: 0, automatico: 20000 });
  assert.equal((await l.n.get("/v1/empresa/saldo")).corpo.units[0].value, antes); assert.deepEqual((await l.n.get("/v1/empresa/saldo/movimentos")).corpo, linhas); assert.equal((await passar(500)).corpo.error, "sem-saldo"); assert.equal((await publicar()).modo, "automatico");
});
test("a passagem respeita a reserva, a comissão que não saiu e a recarga que caiu e ainda não entrou", async () => {
  await por(u, 30000); await ligar(); await M.CredencialGateway.update({ reservaCentavos: 5000 }, { where: { situacao: "ativa" } }); conta(34999); assert.equal((await passar(300)).corpo.falta, 0.01);
  const c = await recarga(100); f.pagar(txidDe(c.idExterno)); conta(44999); assert.equal((await passar(300)).corpo.falta, 0.01); conta(45000); assert.equal((await passar(299)).corpo.error, "valor-diferente");
  const rs = await Promise.all([passar(300), passar(300), passar(300)]); assert.equal(rs.filter((r) => r.status === 200).length, 1, JSON.stringify(rs.map((r) => r.corpo))); assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: 30000 }); assert.equal(await M.Movimento.count({ where: { tipo: "passagem" } }), 2);
  assert.doesNotMatch(JSON.stringify((await l.n.get("/v1/empresa/saldo/movimentos")).corpo), /passagem|passado de conta/); assert.equal((await caixa(["manual"])).naoESeu, 0);
});
test("unidade devendo não passa, e ninguém fica negativo", async () => {
  const dois = await novaEmpresa(); await por(u, 10000); await tx((t) => lancar({ unidadeId: dois.unidades[0].id, tipo: "ajuste", centavos: -4000, texto: "x", chave: randomUUID(), podeFaltar: true }, t)); await ligar(); conta(10000); assert.equal((await passar(100)).status, 200);
  assert.deepEqual(await partesDoSaldo(dois.unidades[0].id), { manual: -4000, automatico: 0 }); assert.deepEqual(await partesDoSaldo(u.id), { manual: 0, automatico: 10000 });
});
test("a comissão só conta missão fechada, sai uma vez por semana e depois das pessoas", async () => {
  await ligar(); await trabalhou("automatico"); await por(u, 20000, "automatico"); await publicar(); const { devido, comissao } = await contaDoAutomatico(); assert.equal(comissao, 800, "10% de R$ 80,00, sem a missão aberta");
  conta(devido + 800); assert.equal((await separarComissao()).feita, true); assert.deepEqual(daComissao().map((d) => d.valor), ["8.00"]); assert.equal((await contaDoAutomatico()).comissao, 0);
});
test("a comissão sai para a chave dela, e só para ela; repetir não paga de novo", async () => {
  await ligar(); await trabalhou("automatico"); await noRepasse(); conta(800); const rs = await Promise.all([separarComissao(), separarComissao(), separarComissao()]); assert.equal(rs.filter((r) => r.feita).length, 1, JSON.stringify(rs));
  await conferirComissoes(); assert.deepEqual(daComissao().map((d) => d.valor), ["8.00"]); assert.equal([...f.envios.values()].find((e) => e.idEnvio.startsWith("m")).favorecido.chave, COMISSAO); const [c] = await M.Comissao.findAll(); assert.equal(c.situacao, "pago"); assert.equal((await n.get(`${G}/comissoes`)).corpo.itens[0].valor, 8);
  assert.equal((await separarComissao()).feita, false); await trabalhou("automatico"); await noRepasse(); conta(800); assert.equal((await separarComissao()).feita, true); assert.equal(daComissao().length, 2);
});
test("a tarifa da Efí sai da comissão: a conta tem menos, a comissão sai menor e as pessoas recebem inteiro", async () => {
  await ligar(); await trabalhou("automatico"); await noRepasse(); conta(650); assert.equal((await separarComissao()).feita, true); assert.deepEqual(f.debitos.map((d) => d.valor).sort(), ["6.50", "80.00"]);
});
test("falta dinheiro na conta: um e-mail por valor, a comissão para e o Pix das pessoas continua", async () => {
  await ligar(); await por(u, 50000, "automatico"); await trabalhou("automatico"); conta(40000); await conferirTodoDia(); await conferirTodoDia(); const vezes = donos(/Falta dinheiro na conta/); assert.equal(vezes, 1); const v = (await n.get(`${G}/conferencia`)).corpo; assert.deepEqual([v.cobre, v.naConta, v.falta], [false, 400, Math.round((v.devido - 400) * 100) / 100]); assert(v.falta > 0);
  await noRepasse(); assert.equal(f.debitos.length, 1); conta(40000); assert.equal((await separarComissao()).feita, false); assert.equal(daComissao().length, 0); conta(60000); await conferirTodoDia(); assert.equal(donos(/Falta dinheiro na conta/), 1); assert.equal((await separarComissao()).feita, true);
});
test("a comissão cai sem resposta: o mesmo id, um débito só; recusada, outra nasce depois", async () => {
  await ligar(); await trabalhou("automatico"); await noRepasse(); conta(800); f.defeito = (p) => (p.caminho.startsWith("/v3") ? "cair-depois" : null); await separarComissao(); f.defeito = null; assert.equal((await M.Comissao.findOne()).situacao, "enviando"); adiantar(11 * MIN); await conferirComissoes(); await conferirComissoes(); assert.equal((await M.Comissao.findOne()).situacao, "pago"); assert.equal(daComissao().length, 1);
  await trabalhou("automatico"); await noRepasse(); conta(800); f.resultado = () => ({ status: 422, nome: "algum_limite" }); await separarComissao(); assert.equal(await M.Comissao.count({ where: { situacao: "falhou" } }), 1); f.resultado = () => "REALIZADO"; assert.equal((await separarComissao()).feita, true); assert.equal(daComissao().length, 2);
});
test("sem automático nenhum, a tarefa da comissão e a conferência não chamam a Efí", async () => {
  await por(u, 5000); await trabalhou("manual"); f.pedidos.length = 0; await M.sequelize.query("TRUNCATE credenciais_gateway CASCADE"); assert.equal((await separarComissao()).feita, false); assert.deepEqual(await conferirTodoDia(), { falta: 0 }); assert.equal(f.pedidos.length, 0);
});

/** Tudo o que entrou em cada parte precisa estar em algum lugar: no saldo, preso em missão, com a pessoa ou com o Ponto União. */
async function sobraDoLivro(modo) {
  const [[v]] = await M.sequelize.query(`SELECT (SELECT coalesce(sum(centavos), 0) FROM movimentos WHERE modo = :modo AND tipo IN ('recarga','passagem'))::bigint AS entrou, (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE modo = :modo AND situacao = 'pago')::bigint AS pagos,
    (SELECT coalesce(sum(taxa_centavos), 0) FROM repasses WHERE modo = :modo AND situacao <> 'falhou')::bigint AS adiantar, (SELECT coalesce(sum(round(p.valor_centavos * m.taxa_pct / 100)), 0) FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.modo = :modo AND p.horas_ok_em IS NOT NULL)::bigint AS taxa`, { replacements: { modo } });
  return v.entrou - Math.round((await caixa([modo])).naoESeu * 100) - v.pagos - v.adiantar - v.taxa;
}
const retrato = async () => JSON.stringify([await M.Movimento.findAll({ order: ["id"], raw: true }), await M.Ganho.findAll({ order: ["id"], raw: true }), await M.Repasse.findAll({ order: ["id"], raw: true }), await M.Cobranca.findAll({ order: ["id"], raw: true }), await M.Missao.findAll({ order: ["id"], raw: true })]);
const fecha = async (quando) => assert.deepEqual([await sobraDoLivro("manual"), await sobraDoLivro("automatico")], [0, 0], quando);

test("ligar, voltar e ligar com recarga, missão, antecipação e Pix abertos nos dois modos: a troca não muda uma linha, e o livro fecha no centavo", async () => {
  await por(u, 200000); await por(u, 200000, "automatico"); f.resultado = () => "EM_PROCESSAMENTO";
  for (const modo of ["manual", "automatico"]) {
    await (modo === "manual" ? voltar() : ligar()); await recarga(modo === "manual" ? 300 : 400); await publicar(); const a = await trabalhou(modo, undefined, { emHoras: -20, paga: true }); await trabalhou(modo, undefined, { paga: true });
    const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: [a.missao] }); assert.equal(r.status, 201, JSON.stringify(r.corpo));
  }
  await fecha("antes"); const antes = await retrato(); for (const vira of [voltar, ligar, voltar, ligar, voltar]) { await vira(); assert.equal(await retrato(), antes); } await fecha("depois das trocas");
  assert.deepEqual((await M.Repasse.findAll({ where: { tipo: "antecipado" }, order: ["modo"] })).map((r) => [r.modo, r.situacao]), [["automatico", "enviando"], ["manual", "enviando"]]);
  for (const e of f.envios.values()) Object.assign(e, { status: "REALIZADO", horario: { ...e.horario, liquidacao: "2026-12-25T12:00:01.000Z" } }); f.resultado = () => "REALIZADO"; const c = await M.Cobranca.findOne({ where: { modo: "automatico" } }); f.pagar(txidDe(c.idExterno));
  await noRepasse(); adiantar(90 * MIN); await conferirPendentes(); await fecha("no fim"); assert.equal(await M.Repasse.count({ where: { modo: "automatico", situacao: "pago" } }), 2); assert.equal(await M.Repasse.count({ where: { modo: "manual", situacao: "enviando" } }), 2, "estes a equipe faz");
  assert.equal((await partesDoSaldo(u.id)).automatico, 200000 - 2 * 8800 + 40000); assert.equal(new Set(f.debitos.map((d) => d.envio)).size, f.debitos.length);
});
test("voltar para o manual com Pix no ar: ele termina pela Efí, sem segundo envio, com a data que a Efí deu", async () => {
  await ligar(); const a = await trabalhou("automatico"); f.resultado = () => "EM_PROCESSAMENTO"; await noRepasse(); const r = await M.Repasse.findOne({ where: { contaId: a.conta.id } }); assert.equal(r.situacao, "enviando"); assert.equal(f.debitos.length, 1); await voltar();
  adiantar(6 * MIN); await conferirPendentes(); assert.equal((await r.reload()).situacao, "enviando"); assert.equal((await n.put(`/v1/equipe/dinheiro/repasses/${r.id}/pago`, {})).status >= 400, true, "a equipe não paga por cima");
  const liquidacao = new Date(+agora() - 20 * MIN).toISOString(), e = [...f.envios.values()][0]; Object.assign(e, { status: "REALIZADO", horario: { ...e.horario, liquidacao } }); adiantar(6 * MIN); await conferirPendentes();
  await r.reload(); assert.deepEqual([r.situacao, r.modo, r.pagoEm.toISOString()], ["pago", "automatico", liquidacao], "a data da Efí, e não a da conferência"); assert.equal(f.debitos.length, 1); assert.equal(await M.Repasse.count(), 1);
});
test("a data do pagamento decide o mês: pago dia 31, conferido dia 1º, conta em dezembro", async () => {
  await ligar(); const a = await trabalhou("automatico"); f.resultado = () => "EM_PROCESSAMENTO"; await noRepasse(); assert.equal((await a.n.get("/v1/autonomo/ganhos/extrato")).corpo.itens[0].paidOn, undefined, "ainda não caiu"); const virou = instante("2027-01-01", 5); if (agora() < virou) adiantar(virou - agora());
  const e = [...f.envios.values()][0]; Object.assign(e, { status: "REALIZADO", horario: { ...e.horario, liquidacao: "2027-01-01T02:58:00.000Z" } }); adiantar(6 * MIN); await conferirPendentes(); const r = await M.Repasse.findOne(); assert.equal(r.situacao, "pago"); assert.equal(diaEm(r.pagoEm), "2026-12-31"); assert.equal((await a.n.get("/v1/autonomo/ganhos/extrato")).corpo.itens[0].paidOn, "2026-12-31");
});
test("comissão: nunca antes de a loja confirmar, uma vez por missão, e nada de falta ou missão cancelada", async () => {
  await ligar(); const a = await novoAutonomo(), quanto = async () => (await contaDoAutomatico()).comissao, nova = (extra) => novaMissao({ empresa: l.empresa, unidade: u, emHoras: -30, pagaAntes: true, vagas: 1, taxaPct: 10, modo: "automatico", pessoas: [[a.conta, "presente"]], ...extra });
  const m = await nova(); assert.equal(await quanto(), 0, "trabalhou, e a loja ainda não confirmou"); const confirmar = () => comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: l.conta.id, acao: "horas" }, t)); await confirmar(); assert.equal(await quanto(), 800); await confirmar().catch(() => {}); assert.equal(await quanto(), 800);
  const falta = await nova({ emHoras: -1, pessoas: [[a.conta, "confirmada"]] }); assert.equal((await l.n.post(`/v1/empresa/missoes/${falta.id}/pessoas/${a.conta.id}/falta`)).status, 200); assert.equal(await quanto(), 800); await nova({ emHoras: 48, pessoas: [], canceladaEm: agora() }); assert.equal(await quanto(), 800);
  await m.update({ canceladaEm: agora() }); assert.equal(await quanto(), 0, "cancelada depois, volta");
});
test("valor corrigido depois de a comissão sair: a diferença desconta da seguinte, e nunca fica negativa", async () => {
  await ligar(); const a = await trabalhou("automatico"); await noRepasse(); conta(800); assert.equal((await separarComissao()).feita, true); await M.Participacao.update({ valorCentavos: 6000 }, { where: { missaoId: a.missao } }); assert.equal((await contaDoAutomatico()).comissao, 0);
  await trabalhou("automatico"); assert.equal((await contaDoAutomatico()).comissao, 600, "8,00 menos os 2,00 que saíram a mais");
});
test("certificado vencido com o automático ligado: nada sai, o valor fica guardado, os donos sabem; com o novo, sai uma vez", async () => {
  await ligar(); await trabalhou("automatico"); await trabalhou("automatico"); const velha = await M.CredencialGateway.findOne(); irParaOVencimento(velha); f.pedidos.length = 0; await cuidarDasCredenciais(); assert.equal(donos(/certificado da Efí venceu/), 1);
  await fecharRepasses(); for (let i = 0; i < 3; i++) { adiantar(61 * MIN); await continuarSaida(); await conferirPendentes(); } assert.equal(f.pedidos.filter((p) => p.startsWith("PUT /v3")).length, 0); assert.equal(await M.Repasse.count({ where: { situacao: "enviando" } }), 2); assert.equal(await M.Repasse.count({ where: { situacao: "falhou" } }), 0);
  await velha.update({ situacao: "antiga", antigaAte: new Date(+agora() + 30 * 864e5) }); await novaCredencial(f); await continuarSaida(); adiantar(6 * MIN); await conferirPendentes(); assert.equal(await M.Repasse.count({ where: { situacao: "pago" } }), 2); assert.equal(f.debitos.length, 2);
});
test("credencial desligada com o automático ligado: os Pix esperam, e a de outra conta não paga o que é da antiga", async () => {
  await ligar(); await trabalhou("automatico"); const velha = await M.CredencialGateway.findOne(); await velha.update({ situacao: "desligada", valoresCifrados: null, desligadaEm: agora(), motivo: "teste" }); await noRepasse(); assert.equal(f.debitos.length, 0); assert.equal(await M.Repasse.count({ where: { situacao: "enviando" } }), 1);
  const outra = await novaCredencial(f, { chavePix: "caixa@exemplo.com" }); await continuarSaida(); assert.equal(f.debitos.length, 0); await outra.update({ situacao: "antiga", antigaAte: new Date(+agora() + 30 * 864e5) }); await novaCredencial(f); adiantar(61 * MIN); await continuarSaida(); adiantar(61 * MIN); await continuarSaida(); assert.equal(f.debitos.length, 1, "a mesma conta de volta, com outra credencial");
});
