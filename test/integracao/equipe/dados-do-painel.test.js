/** O que o Início e o Pix do admin leem: agenda, presença, saldo acabando, conta de 30 dias e quem recebe cada Pix. Toda soma é conferida contra outra rota. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { pedirRevisao } from "../../../src/features/cadastro/cadastro.service.js";
import { responderPedido } from "../../../src/features/equipe-apoio/equipe-pedidos.service.js";
import { FILAS } from "../../../src/features/equipe-painel/filas.constants.js";
import { responder } from "../../../src/features/suporte/pedidos.service.js";
import { justificar } from "../../../src/features/suspensao/suspensao.service.js";
import { avisarSaldoBaixo } from "../../../src/features/tarefas/saldo-baixo.service.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, instante } from "../../../src/utils/tempo.js";
import { FOTO } from "../../apoio/anexos.js";
import { contarConsultas, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, somarDias, subir, trocarRegras } from "../../apoio/index.js";
import { novaTurma } from "../../apoio/turmas.js";

const E = "/v1/equipe", D = `${E}/dinheiro`, HORA = 36e5;
before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const hoje = () => diaEm(agora()), dia = (n) => somarDias(hoje(), n), fim = (d) => instante(d, 1440) - 1;
const pix = (a, extra = {}) => M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: hoje(), centavos: 8000, taxaCentavos: 0, situacao: "enviando", motivo: "", chaveMascarada: "•••4725", idExterno: `pix-${randomUUID()}-1`, ...extra });
const entrou = (u, centavos, extra = {}) => M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos, texto: "Pix", chave: `x:${randomUUID()}`, em: agora(), ...extra });
const cobranca = (l, extra = {}) => M.Cobranca.create({ empresaId: l.empresa.id, unidadeId: l.unidades[0].id, metodo: "pix", centavos: 10000, codigo: "", situacao: "aberta", idExterno: randomUUID(), venceEm: new Date(+agora() + 24 * HORA), pedidaPorNome: "Sônia", ...extra });
const gateway = async () => ({ provedor: "efi", credencialId: (await M.CredencialGateway.create({ provedor: "efi", ambiente: "teste", valoresCifrados: Buffer.from("x"), finais: {}, contaIndice: "x", certificadoDe: agora(), certificadoAte: agora() })).id });
/** A mesma conta por três caminhos: agenda, /filas e /painel. */
async function confere(n) {
  const [a, { filas }, painel] = [ok(await n.get(`${E}/agenda`)), ok(await n.get(`${E}/filas`)), ok(await n.get(`${E}/painel`))];
  assert.deepEqual(painel.filas, filas);
  const cents = (v) => Math.round((v ?? 0) * 100);
  for (const [nome, f] of Object.entries(filas)) {
    const linhas = a.itens.filter((i) => i.fila === nome);
    if (FILAS[nome].dentro) { assert.equal(linhas.length, 0, nome); continue; }
    assert.equal(linhas.reduce((t, i) => t + i.quantos, 0), f.quantos, nome);
    if (f.total !== undefined) assert.equal(linhas.reduce((t, i) => t + cents(i.total), 0), cents(f.total), nome); else assert.ok(linhas.every((i) => i.total === null), nome);
    if (f.quantos) assert.equal(new Date(Math.min(...linhas.map((i) => new Date(i.desde)))).toISOString(), f.desde, nome);
  }
  assert.equal(a.quantos, a.itens.reduce((t, i) => t + i.quantos, 0));
  assert.equal(a.itens.reduce((t, i) => t + i.alertas, 0) >= filas.pixComAlerta.quantos, true);
  return a;
}

test("sem dados: agenda, saldo, conta e presença respondem vazio, e só a equipe entra", async () => {
  const { n } = await novaEquipe(), a = await confere(n), loja = await novaEmpresa();
  assert.deepEqual([a.itens, a.quantos], [[], 0]);
  assert.deepEqual(ok(await n.get(`${D}/saldos-baixos`)), { minimo: 200, empresas: 0, itens: [], proximo: null, total: 0 });
  const p = ok(await n.get(`${E}/painel`)); assert.deepEqual(p.hoje.semCheckin, { missoes: 0, pessoas: 0 });
  assert.deepEqual(p.conta, { comeco: 0, entrou: { total: 0, recargas: 0, faturas: 0, adicionado: 0, correcoes: 0 }, saiu: { total: 0, pix: 0, empresas: 0 }, fim: 0 });
  for (const rota of ["agenda", "dinheiro/saldos-baixos", `fotos/${randomUUID()}/128`]) assert.equal((await loja.n.get(`${E}/${rota}`)).status, 401, rota);
});

/** Um caso em cada fila. */
async function umEmCada(eq) {
  const l = await novaEmpresa({ nome: "Mercado Sol" }), a = await novoAutonomo({ nome: "Ana Paiva" }), b = await novoAutonomo({ nome: "Bia Reis" }), em = agora(), c = { contaId: a.conta.id };
  const arquivo = (papel) => M.Arquivo.create({ contaId: a.conta.id, papel, mime: "image/jpeg", tamanho: 1, situacao: "pronto" });
  const nova = await M.Conta.create({ tipo: "autonomo", email: "nova@exemplo.com", senhaHash: "x" }), outra = await M.Conta.create({ tipo: "autonomo", email: "outra@exemplo.com", senhaHash: "x" });
  await M.Cadastro.create({ contaId: nova.id, tipo: "autonomo", status: "analise", enviadoEm: em, dados: { nome: "Nova Pessoa" } });
  await M.Cadastro.create({ contaId: outra.id, tipo: "autonomo", status: "recusado", revisao: true, enviadoEm: em, dados: { nome: "Outra Pessoa" } });
  await M.Documento.create({ ...c, tipo: "rg", arquivoId: (await arquivo("doc:rg")).id, situacao: "analise", pedido: false, motivo: "", enviadoEm: em });
  await M.Carteira.create({ ...c, arquivoId: (await arquivo("carteira")).id, funcoes: ["caixa"], situacao: "analise", enviadaEm: em, ate: dia(3) });
  await M.Alerta.create({ ...c, origem: "documento", alvo: randomUUID(), recusa: "adulterado", nota: "x", trava: true, regraVersao: 1, abertoPor: eq.conta.id, abertoEm: em });
  await l.gestor.update({ vinculo: "" });
  const t = await novaTurma(eq), turma = await M.Turma.findByPk(t.id); await turma.update({ inicioEm: new Date(+em - 5 * HORA), fimEm: new Date(+em - 2 * HORA) });
  await M.TurmaInscricao.create({ turmaId: t.id, ...c, situacao: "inscrita", inscritaEm: em, regraVersao: 1 });
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -30, vagas: 3, pessoas: [[a.conta, "analise", { acerto: { stage: "revisao", hours: 3 } }], [b.conta, "barrada", { negada: { stage: "revisao" } }]] });
  const pa = await M.Participacao.findOne({ where: c }), m2 = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -60, pessoas: [[b.conta, "falta"]] }), pb = await M.Participacao.findOne({ where: { missaoId: m2.id } });
  await M.Suspensao.create({ contaId: b.conta.id, participacaoId: pb.id, desde: dia(-1), ate: dia(1), justificativa: { texto: "x" }, regraVersao: 1 });
  const g = await M.Ganho.create({ ...c, participacaoId: pa.id, missaoId: m.id, centavos: 8000, repassePrevisto: dia(3), regraVersao: 1 });
  await M.Retencao.create({ ganhoId: g.id, motivo: "x", situacao: "analise", texto: "", por: eq.conta.id });
  await M.Contestacao.create({ tipo: "ganho", ...c, ganhoId: g.id, motivo: "x", texto: "x", situacao: "analise" });
  await M.Contestacao.create({ tipo: "nota", ...c, participacaoId: pa.id, motivo: "x", texto: "x", situacao: "analise" });
  for (const grupo of ["suporte", "lgpd", "seguro", "conta"]) await M.Pedido.create({ ...c, grupo, tipo: "x", assunto: "x", texto: "x", onde: "", dados: {}, situacao: "enviado", ...(grupo === "lgpd" && { prazo: dia(15) }) });
  await cobranca(l, { informadaEm: em });
  await M.Fatura.create({ empresaId: l.empresa.id, competencia: "2026-10", vencimento: dia(-2), fechadaEm: em, totalCentavos: 5000, taxaCentavos: 0, situacao: "aberta", regraVersao: 1 });
  await (await novaEmpresa({ nome: "Padaria Lua" })).empresa.update({ encerramentoPedidoEm: em });
  await M.ComunidadePerfil.create({ ...c, nome: "Ana", mostra: {} }); await M.ComunidadeItem.create({ ...c, assunto: "conversa", texto: "x", situacao: "analise" });
  await M.Camiseta.create({ ...c, tamanho: "M", modo: "retirada", estado: "pedida" }); await M.Dica.create({ ...c, assunto: "", texto: "x", situacao: "analise" });
  await pix(a); await pix(b, { tipo: "antecipado", previstoEm: new Date(+em - HORA) }); await pix(a, { situacao: "falhou", dia: dia(-7) }); await pix(b, { modo: "automatico", esperaMotivo: "recusa", esperaDesde: em, ...(await gateway()) });
  return { l, a, b, turma };
}
test("agenda: toda fila tem linha, nome de quem espera e a mesma contagem de /filas", async () => {
  const eq = await novaEquipe(), { l } = await umEmCada(eq);
  const r = await confere(eq.n), filas = new Set(r.itens.map((i) => i.fila));
  assert.deepEqual(Object.keys(FILAS).filter((f) => !FILAS[f].dentro && !filas.has(f)), []);
  assert.ok(r.itens.every((i) => i.nomes.length && i.nomes.every(Boolean) && i.acao && i.mais === 0), JSON.stringify(r.itens));
  const linha = (f) => r.itens.find((i) => i.fila === f);
  assert.deepEqual(["cadastros", "recargas", "vinculos", "turmas", "encerramentos", "suporte"].map((f) => linha(f).nomes[0]), ["Nova Pessoa", "Mercado Sol", l.gestor.nome, "Caixa na prática", "Padaria Lua", "Ana Paiva"]);
  assert.deepEqual(["antecipacoes", "faturasVencidas", "pixDaSemana", "carteiras", "lgpd", "suporte", "pixComFalha"].map((f) => linha(f).quando), ["atrasado", "atrasado", "hoje", "semana", "depois", "livre", "livre"]);
  assert.equal(+new Date(linha("carteiras").prazo), fim(dia(3))); assert.equal(linha("suporte").prazo, null);
  const ordem = ["atrasado", "hoje", "amanha", "semana", "depois", "livre"], lugares = r.itens.map((i) => ordem.indexOf(i.quando)); assert.deepEqual(lugares, lugares.toSorted((x, y) => x - y));
  const texto = JSON.stringify(r); for (const segredo of ["52998224725", "4725", "@exemplo.com"]) assert.ok(!texto.includes(segredo), segredo);
});

test("agenda: separa por prazo, junta a mesma pessoa e corta em três nomes", async () => {
  const { n } = await novaEquipe(), gente = []; for (let i = 0; i < 5; i += 1) gente.push(await novoAutonomo({ nome: `Pessoa ${"ABCDE"[i]}` }));
  const quando = [-1, 0, 1, 7, 8]; for (const [i, d] of quando.entries()) await pix(gente[i], { tipo: "antecipado", centavos: 1000 + i, previstoEm: new Date(fim(dia(d))) });
  const r = (await confere(n)).itens; assert.deepEqual(r.map((i) => [i.quando, i.total, i.nomes[0]]), [["atrasado", 10, "Pessoa A"], ["hoje", 10.01, "Pessoa B"], ["amanha", 10.02, "Pessoa C"], ["semana", 10.03, "Pessoa D"], ["depois", 10.04, "Pessoa E"]]);
  await M.Repasse.destroy({ where: {} }); for (const g of gente) await pix(g); for (let i = 0; i < 2; i += 1) await pix(gente[0], { tipo: "antecipado" });
  const s = (await confere(n)).itens; assert.deepEqual(s.map((i) => [i.fila, i.quantos, i.nomes.length, i.mais]), [["pixDaSemana", 5, 3, 2], ["antecipacoes", 2, 1, 1]]);
});

test("chave trocada: marcada na linha, contada uma vez; a do automático entra em Pix parado", async () => {
  const { n } = await novaEquipe(), [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], trocou = { pixTrocadoEm: agora(), pixTrocadoPor: "pessoa", pixAnterior: "•••1" };
  for (const x of [a, b, c]) await x.autonomo.update(trocou);
  const doGateway = { modo: "automatico", esperaDesde: agora(), ...(await gateway()) };
  await pix(a); await pix(b, { ...doGateway, esperaMotivo: "chave" }); await pix(c, { ...doGateway, esperaMotivo: "fila" });
  const r = await confere(n), { filas } = ok(await n.get(`${E}/filas`));
  assert.deepEqual([filas.pixDaSemana.quantos, filas.pixParados.quantos, filas.pixComAlerta.quantos, r.quantos], [1, 1, 2, 2]); assert.deepEqual(r.itens.map((i) => i.alertas), [1, 1]);
  for (const fila of ["pixDaSemana", "pixParados", "pixComAlerta", "antecipacoes", "pixComFalha"]) { const l = ok(await n.get(`${D}/repasses?fila=${fila}`)); assert.deepEqual([l.total, l.soma], [filas[fila].quantos, filas[fila].total], fila); }
  assert.equal(ok(await n.get(`${D}/repasses/semana`)).comAlerta.quantos, 1); assert.equal((await n.get(`${D}/repasses?fila=outra`)).status, 400);
});

test("presença: só falta quem passou da tolerância da missão, mesmo que a regra mude depois", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), g = []; for (const nome of ["Ana", "Bia", "Caio", "Davi"]) g.push(await novoAutonomo({ nome }));
  const [a, b, c, d] = g.map((x) => x.conta), onde = { empresa: l.empresa, unidade: l.unidades[0], vagas: 5 }; // tolerância de 10 minutos
  const tarde = await novaMissao({ ...onde, emHoras: -0.5, pessoas: [[a, "presente", { entradaEm: agora() }], [b, "confirmada"], [c, "reservada"], [d, "saiu"]] });
  const cedo = await novaMissao({ ...onde, emHoras: -0.1, pessoas: [[d, "confirmada"]] }), futura = await novaMissao({ ...onde, emHoras: 3, pessoas: [[a, "confirmada"]] });
  const cancelada = await novaMissao({ ...onde, emHoras: -1, pessoas: [[d, "confirmada"]], canceladaEm: agora() });
  const ver = async (q = "quando=todas") => new Map(ok(await n.get(`${E}/missoes?${q}`)).itens.map((m) => [m.id, m]));
  const l1 = await ver(), x = l1.get(tarde.id);
  assert.deepEqual([x.seats, x.reservadas, x.chegaram, x.semCheckin.map((p) => [p.conta, p.nome])], [5, 3, 1, [[b.id, "Bia"], [c.id, "Caio"]]]); assert.ok(x.semCheckin.every((p) => p.minutos >= 30 && p.minutos <= 32));
  for (const m of [cedo, futura, cancelada]) assert.deepEqual([l1.get(m.id).chegaram, l1.get(m.id).semCheckin], [0, []]);
  assert.deepEqual([...(await ver("quando=acontecendo&semCheckin=true")).keys()], [tarde.id]);
  assert.deepEqual(ok(await n.get(`${E}/painel`)).hoje.semCheckin, { missoes: 1, pessoas: 2 });
  const versao = await trocarRegras({ TOLERANCIA_MIN: 0 }); assert.equal((await ver()).get(cedo.id).semCheckin.length, 0, "a missão segue a regra em que nasceu");
  await cedo.update({ regraVersao: versao }); assert.equal((await ver()).get(cedo.id).semCheckin.length, 1);
});

test("saldo acabando: a regra decide, com reservado e recarga em aberto, do menor saldo ao maior", async () => {
  const { n } = await novaEquipe(), ver = async (q = "") => ok(await n.get(`${D}/saldos-baixos${q}`));
  const l = await novaEmpresa({ nome: "Sol", unidades: ["A", "B", "C"], modo: "saldo" }), nunca = await novaEmpresa({ modo: "saldo" }), f = await novaEmpresa({ nome: "Fatura", modo: "fatura" }), fora = await novaEmpresa({ situacao: "desativada" });
  const [A, B, C] = l.unidades; await entrou(A, 15000); await entrou(B, 5000); await entrou(C, 20000); await entrou(f.unidades[0], 100); await entrou(fora.unidades[0], 100);
  await novaMissao({ empresa: l.empresa, unidade: B, vagas: 2, pagaAntes: true, taxaPct: 10 }); await novaMissao({ empresa: l.empresa, unidade: A, vagas: 1, pagaAntes: false, taxaPct: 10 });
  await cobranca(l, { unidadeId: B.id, informadaEm: agora() }); await cobranca(l, { unidadeId: B.id, centavos: 777 }); await cobranca(l, { unidadeId: A.id, venceEm: new Date(+agora() - HORA) });
  const r = await ver(); assert.deepEqual(r.itens.map((i) => [i.empresa.nome, i.unidade.nome, i.saldo, i.reservado, i.recarga && [i.recarga.fase, i.recarga.valor]]), [["Fatura", "Centro", 1, 0, null], ["Sol", "B", 50, 176, ["conferencia", 100]], ["Sol", "A", 150, 0, null]]);
  assert.deepEqual([r.minimo, r.total, r.empresas], [200, 3, 2]); assert.ok(!JSON.stringify(r).includes(nunca.empresa.id));
  const uma = await ver("?limite=1"); assert.deepEqual([uma.itens.length, uma.proximo, uma.total], [1, "1", 3]);
  assert.equal(await avisarSaldoBaixo(), 3, "o aviso à empresa usa a mesma lista");
  await trocarRegras({ SALDO_BAIXO: 100 }); assert.deepEqual((await ver()).itens.map((i) => i.unidade.nome), ["Centro", "B"]);
  await trocarRegras({ SALDO_BAIXO: 100, FATURA_LIGADA: true }); assert.deepEqual((await ver()).itens.map((i) => i.empresa.nome), ["Sol"], "quem paga por fatura não entra");
});

test("a conta fecha: começo + entrou - saiu = fim, e o fim de um período é o começo do outro", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ modo: "saldo" }), a = await novoAutonomo(), u = l.unidades[0], ha = (d) => instante(dia(-d), 720);
  await cobranca(l, { situacao: "paga", centavos: 20000, recebidoCentavos: 18000, pagaEm: ha(40) }); await cobranca(l, { situacao: "paga", centavos: 10000, pagaEm: ha(3) }); await cobranca(l);
  await entrou(u, 5000, { chave: "equipe:1", em: ha(2) }); await entrou(u, 18000, { chave: "recarga:x", em: ha(40) }); await entrou(u, -1000, { tipo: "ajuste", em: ha(1) }); await entrou(u, -700, { tipo: "devolucao", em: ha(1) });
  await pix(a, { situacao: "pago", pagoEm: ha(35), centavos: 4000, dia: dia(-35) }); await pix(a, { situacao: "pago", pagoEm: ha(5), centavos: 2500, taxaCentavos: 50, dia: dia(-5) }); await pix(a, { situacao: "falhou", dia: dia(-4) }); await pix(a);
  const ver = async (q = "") => ok(await n.get(`${E}/painel${q}`)), p = await ver();
  assert.deepEqual(p.conta, { comeco: 140, entrou: { total: 140, recargas: 100, faturas: 0, adicionado: 50, correcoes: -10 }, saiu: { total: 32, pix: 25, empresas: 7 }, fim: 248 });
  assert.equal(p.dinheiro.recebido, 100); assert.equal((await ver(`?de=${dia(-50)}`)).dinheiro.recebido, 280, "conta o que chegou, e não o que foi pedido");
  for (const corte of [0, 1, 2, 3, 5, 6, 35, 36, 40]) { const [x, y] = [(await ver(`?de=${dia(-60)}&ate=${dia(-corte - 1)}`)).conta, (await ver(`?de=${dia(-corte)}`)).conta]; assert.deepEqual([x.fim, y.fim], [y.comeco, 248], `corte ${corte}`); }
});

test("a conta bate com o caixa: o que há no fim é o das empresas, o das pessoas e o ganho", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ modo: "saldo" }), a = await novoAutonomo(), u = l.unidades[0];
  const r = await cobranca(l, { centavos: 50000, informadaEm: agora() }); ok(await n.post(`${D}/recargas/${r.id}/confirmar`, { recebido: 450 }));
  ok(await n.post(`${D}/unidades/${u.id}/saldo`, { valor: 50, motivo: "Pagou por fora do sistema" }, { "idempotency-key": "chave-teste-1" }), 201);
  const m = await novaMissao({ empresa: l.empresa, unidade: u, emHoras: -30, vagas: 1, pagaAntes: true, taxaPct: 10, pessoas: [[a.conta, "finalizada"]] }); await entrou(u, -8800, { tipo: "missao", missaoId: m.id });
  const { comMissao, fechar, acharPessoa } = await import("../../../src/features/participacao/participacao.service.js"); await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { acao: "horas.ok" }, t));
  const bate = async () => { const [c, g, p] = [ok(await n.get(`${D}/caixa`)), ok(await n.get(`${D}/ganho?de=${dia(-40)}`)), ok(await n.get(`${E}/painel`))]; assert.equal(p.conta.fim, Math.round((c.naoESeu - c.empresas.devendo + g.total) * 100) / 100); return p.conta.fim; };
  assert.equal(await bate(), 500);
  const p = await pix(a); await M.Ganho.update({ repasseId: p.id }, { where: { contaId: a.conta.id } }); assert.equal(await bate(), 500, "pedido ainda não saiu");
  ok(await n.post(`${D}/repasses/${p.id}/feito`, {})); assert.equal(await bate(), 420);
  ok(await n.post(`${D}/repasses/${p.id}/devolvido`, { motivo: "Voltou uma parte", valor: 30 })); assert.equal(await bate(), 450);
  assert.deepEqual([ok(await n.get(`${D}/repasses/${p.id}`))].map((x) => [x.situacao, x.total, x.voltou, x.retido]), [["pago", 50, 30, 0]]);
  ok(await n.post(`${D}/repasses/${p.id}/devolvido`, { motivo: "Voltou o resto" })); assert.equal(await bate(), 500);
});

test("Pix: por pessoa, com foto, verificação e valor retido; a foto só abre para a equipe", async () => {
  const eq = await novaEquipe(), a = await novoAutonomo({ nome: "Ana" }), b = await novoAutonomo({ nome: "Bia" }), l = await novaEmpresa();
  ok(await a.n.put("/v1/conta/foto", FOTO)); await a.conta.reload(); await a.conta.update({ preferencias: { ...a.conta.preferencias, fotoLojas: false } });
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -30, pessoas: [[b.conta, "finalizada"]] }), p = await M.Participacao.findOne();
  const g = await M.Ganho.create({ contaId: b.conta.id, participacaoId: p.id, missaoId: m.id, centavos: 4321, repassePrevisto: dia(3), regraVersao: 1 }); await M.Retencao.create({ ganhoId: g.id, motivo: "x", situacao: "contestado", texto: "", por: eq.conta.id });
  const alerta = await M.Alerta.create({ contaId: b.conta.id, origem: "documento", alvo: randomUUID(), recusa: "adulterado", nota: "x", trava: true, regraVersao: 1, abertoPor: eq.conta.id, abertoEm: agora() });
  await pix(a); await pix(a, { situacao: "pago", dia: dia(-7), pagoEm: agora() }); const deB = await pix(b);
  const ver = async (q) => ok(await eq.n.get(`${D}/repasses?${q}`)), t = await ver("situacao=enviando"), [x, y] = ["Ana", "Bia"].map((nome) => t.itens.find((i) => i.nome === nome));
  assert.deepEqual([x.emVerificacao, x.retido, y.foto, y.emVerificacao, y.retido], [false, 0, "", true, 43.21]); assert.match(x.foto, /^\/v1\/equipe\/fotos\//);
  const um = ok(await eq.n.get(`${D}/repasses/${deB.id}`)); assert.deepEqual([um.emVerificacao, um.retido, um.items], [true, 43.21, []]);
  assert.equal((await ver(`situacao=todas&conta=${a.conta.id}`)).total, 2); assert.equal((await eq.n.get(`${D}/repasses?conta=x`)).status, 400);
  assert.ok(!(await eq.n.get(`${D}/repasses.csv?situacao=todas&conta=${a.conta.id}`)).corpo.toString().includes("Bia"));
  await alerta.update({ situacao: "limpo" }); assert.equal((await ver(`situacao=todas&conta=${b.conta.id}`)).itens[0].emVerificacao, false);
  const foto = await eq.n.get(x.foto); assert.deepEqual([foto.status, foto.cabecalhos.get("content-type").startsWith("image/")], [200, true]);
  for (const outro of [a, l]) assert.equal((await outro.n.get(x.foto)).status, 401); assert.equal((await eq.n.get(x.foto.replace("/128", "/inteira"))).status, 400);
  const doc = await M.Arquivo.create({ contaId: a.conta.id, papel: "doc:rg", mime: "image/jpeg", tamanho: 1, situacao: "pronto" }); assert.equal((await eq.n.get(`${E}/fotos/${doc.id}/128`)).status, 404, "documento não abre por aqui");
  await a.conta.update({ excluidaEm: agora() }); assert.equal((await eq.n.get(x.foto)).status, 404);
});

test("muitos dados: 300 Pix e 900 missões não fazem uma consulta por linha", async () => {
  const eq = await novaEquipe(), lojas = []; for (let i = 0; i < 30; i += 1) { const l = await novaEmpresa({ nome: `Loja ${i}`, modo: "saldo" }); lojas.push(l); await entrou(l.unidades[0], 100 * i + 100); }
  const contas = await M.Conta.bulkCreate(Array.from({ length: 300 }, (_, i) => ({ tipo: "autonomo", email: `m${i}@exemplo.com`, senhaHash: "x" })));
  await M.Autonomo.bulkCreate(contas.map((c, i) => ({ contaId: c.id, nome: `Pessoa ${i}`, apelido: "", pixTipo: "cpf", ...(i % 9 === 0 && { pixTrocadoEm: agora(), pixTrocadoPor: "pessoa", pixAnterior: "•••1" }) })));
  await M.Repasse.bulkCreate(contas.map((c, i) => ({ contaId: c.id, tipo: i % 6 ? "semanal" : "antecipado", dia: hoje(), previstoEm: i % 6 ? null : new Date(+agora() + ((i % 4) - 1) * 24 * HORA), centavos: 1000 + i, taxaCentavos: 0, situacao: i % 25 ? "enviando" : "falhou", motivo: "", chaveMascarada: "x", idExterno: `m-${i}` })));
  const base = (await novaMissao({ empresa: lojas[0].empresa, unidade: lojas[0].unidades[0], emHoras: -1, vagas: 3 })).toJSON();
  const missoes = await M.Missao.bulkCreate(Array.from({ length: 899 }, (_, i) => ({ ...base, id: randomUUID(), lote: randomUUID(), empresaId: lojas[i % 30].empresa.id, unidadeId: lojas[i % 30].unidades[0].id })));
  await M.Participacao.bulkCreate(missoes.flatMap((m, i) => [0, 1].map((k) => ({ missaoId: m.id, contaId: contas[(i + k * 150) % 300].id, situacao: "confirmada", entradaEm: k ? agora() : null }))));
  await M.sequelize.query("ANALYZE");
  const a = await confere(eq.n); assert.equal(a.quantos, 300);
  const medir = async (rota) => { const [r, consultas] = await contarConsultas(() => eq.n.get(rota)); ok(r); return [r.corpo, consultas]; };
  for (const [rota, teto] of [[`${E}/agenda`, 10], [`${E}/painel`, 16], [`${E}/filas`, 6], [`${D}/saldos-baixos?limite=100`, 9]]) { const [, c] = await medir(rota); assert.ok(c <= teto, `${rota}: ${c} consultas`); }
  for (const rota of [`${D}/repasses?fila=pixDaSemana`, `${E}/missoes?quando=acontecendo&semCheckin=true`]) { const [r, poucas] = await medir(`${rota}&limite=1`), [t, todas] = await medir(`${rota}&limite=100`); assert.deepEqual([r.itens.length, t.itens.length, todas], [1, 100, poucas], rota); }
  assert.deepEqual(ok(await eq.n.get(`${E}/painel`)).hoje.semCheckin, { missoes: 899, pessoas: 899 });
});

const DAS_REGRAS = Object.entries(FILAS).filter(([, f]) => f.regra), todosOsPrazos = (h) => Object.fromEntries(DAS_REGRAS.map(([, f]) => [f.regra, h]));
const LISTAS = {
  cadastros: "cadastros?situacao=analise", revisoes: "cadastros?situacao=revisao", documentos: "documentos", alertas: "alertas?situacao=aberto", vinculos: "vinculos", turmas: "turmas?situacao=marcar", horas: "missoes/horas", negadas: "missoes/negadas",
  suspensoes: "missoes/suspensoes", contestacoes: "dinheiro/contestacoes?tipo=ganho", avaliacoes: "avaliacoes", retidos: "dinheiro/retidos", suporte: "pedidos?grupo=suporte", seguro: "pedidos?grupo=seguro", contas: "pedidos?grupo=conta",
  recargas: "dinheiro/recargas?fase=conferencia", pixComFalha: "dinheiro/repasses?fila=pixComFalha", encerramentos: "contas?area=empresa&busca=Padaria", comunidade: "comunidade/fila?filtro=analise", camisetas: "camisetas?estado=pedida", dicas: "dicas?situacao=analise",
};
test("prazo da equipe: começa desligado, vale para o que chega depois e nunca muda o que já esperava", async () => {
  const eq = await novaEquipe(), { a, l } = await umEmCada(eq), prazosDe = async () => { const r = await confere(eq.n); return new Map(DAS_REGRAS.map(([f]) => [f, r.itens.filter((i) => i.fila === f).map((i) => i.prazo)])); };
  const semNenhum = async () => {
    for (const [f, p] of await prazosDe()) assert.deepEqual(p, [null], f);
    for (const [f, rota] of Object.entries(LISTAS)) { const { itens } = ok(await eq.n.get(`${E}/${rota}`)); assert.equal(itens.length, 1, f); assert.deepEqual([itens[0].responderAte, itens[0].atrasado], [null, false], f); }
  };
  assert.deepEqual(Object.keys(LISTAS).toSorted(), DAS_REGRAS.map(([f]) => f).toSorted());
  await semNenhum(); await trocarRegras(todosOsPrazos(24)); await semNenhum(); // o que já esperava continua sem prazo
  const { itens: antes } = ok(await eq.n.get(`${E}/agenda`)), fixos = (r) => r.filter((i) => !FILAS[i.fila].regra).map((i) => [i.fila, i.quando, i.prazo]);
  await M.Dica.create({ contaId: a.conta.id, assunto: "", texto: "y", situacao: "analise" });
  const { itens } = ok(await eq.n.get(`${E}/dicas?situacao=analise`)), nova = itens[1]; assert.equal(itens[0].responderAte, null);
  assert.equal(+new Date(nova.responderAte), +(await M.Dica.findByPk(nova.id)).criadoEm + 24 * HORA);
  for (const h of [1, 0]) { await trocarRegras(todosOsPrazos(h)); assert.equal(ok(await eq.n.get(`${E}/dicas?situacao=analise`)).itens[1].responderAte, nova.responderAte, `trocar para ${h} não mexe`); }
  const depois = await confere(eq.n); assert.deepEqual(fixos(depois.itens), fixos(antes), "prazo de lei e de outra regra não muda");
  assert.equal(ok(await eq.n.get(`${E}/filas`)).filas.dicas.ate, nova.responderAte);
  for (const rota of ["/v1/config", "/v1/regras"]) for (const n of [a.n, l.n]) { const r = await n.get(rota); assert.doesNotMatch(JSON.stringify(r.corpo), /PRAZO_|Prazos? da equipe|"responderAte"/, rota); }
});
test("prazo da equipe ligado: aparece igual na agenda, em /filas e em cada lista", async () => {
  const eq = await novaEquipe(); await trocarRegras(todosOsPrazos(24)); const { turma } = await umEmCada(eq);
  const r = await confere(eq.n), { filas } = ok(await eq.n.get(`${E}/filas`));
  for (const [f, rota] of Object.entries(LISTAS)) {
    const linha = r.itens.find((i) => i.fila === f), [item] = ok(await eq.n.get(`${E}/${rota}`)).itens;
    assert.equal(item.responderAte, linha.prazo, f); assert.deepEqual([filas[f].ate, filas[f].atrasado, item.atrasado], [linha.prazo, false, false], f);
    if (f === "turmas") assert.equal(linha.prazo, null, "a turma acabou antes da regra"); else assert.ok(Math.abs(new Date(linha.prazo) - agora() - 24 * HORA) < 6e4, `${f}: ${linha.prazo}`);
  }
  const { itens: [antecipado] } = ok(await eq.n.get(`${D}/repasses?fila=antecipacoes`)); assert.deepEqual([antecipado.atrasado, antecipado.responderAte], [true, null], "a antecipação mantém o atraso dela");
  await turma.update({ fimEm: agora() }); adiantar(3 * HORA); await trocarRegras({ PRAZO_DICAS_H: 1 });
  assert.ok((await prazoDaTurma(eq)) > agora());
});
const prazoDaTurma = async (eq) => new Date(ok(await eq.n.get(`${E}/turmas?situacao=marcar`)).itens[0].responderAte);
test("prazo conta de quando o caso passou a esperar: revisão, justificativa e mensagem nova", async () => {
  const eq = await novaEquipe(), a = await novoAutonomo(), l = await novaEmpresa(), c = { contaId: a.conta.id }, em = agora(); await trocarRegras(todosOsPrazos(10));
  const outra = await M.Conta.create({ tipo: "autonomo", email: "outra@exemplo.com", senhaHash: "x" });
  await M.Cadastro.create({ contaId: outra.id, tipo: "autonomo", status: "recusado", enviadoEm: em, dados: { nome: "Outra" } });
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -60, pessoas: [[a.conta, "falta"]] }), p = await M.Participacao.findOne({ where: { missaoId: m.id } });
  const s = await M.Suspensao.create({ ...c, participacaoId: p.id, desde: dia(-1), ate: dia(3), regraVersao: 1 });
  const x = await M.Pedido.create({ ...c, grupo: "suporte", tipo: "x", assunto: "x", texto: "x", onde: "", dados: {}, situacao: "enviado" });
  await responderPedido(eq.conta, x.id, { texto: "oi", anexos: [] }, "");
  adiantar(5 * HORA); const chegou = +agora(), quem = { conta: a.conta, autonomo: a.autonomo, feito: { em: agora() } };
  await pedirRevisao(outra, true); await responder({ conta: a.conta }, x.id, { texto: "e agora?", anexos: [] }); await justificar(quem, { reason: "saude", text: "fiquei mal" });
  adiantar(2 * HORA); // escrever de novo não recomeça a espera
  await pedirRevisao(outra, true); await responder({ conta: a.conta }, x.id, { texto: "alguém?", anexos: [] }); await justificar(quem, { reason: "saude", text: "fiquei muito mal" }); await s.reload(); await s.update({ ate: dia(2) });
  const { itens } = await confere(eq.n);
  for (const f of ["revisoes", "suporte", "suspensoes"]) { const i = itens.find((y) => y.fila === f); assert.ok(Math.abs(new Date(i.prazo) - chegou - 10 * HORA) < 6e4, `${f}: ${i.prazo}`); }
});
