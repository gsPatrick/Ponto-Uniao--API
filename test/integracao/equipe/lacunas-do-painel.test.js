/** O que faltava às páginas do painel: saldos e planilhas, casos decididos, suspensão prevista, presença em lote, fichas completas, filtros e motivos. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { SUSPENSAO_DIAS } from "../../../src/config/regras.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { sequelize } from "../../../src/models/index.js";
import { contarConsultas, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, somarDias, subir, trocarConteudo } from "../../apoio/index.js";
import { novaTurma } from "../../apoio/turmas.js";

const E = "/v1/equipe", D = `${E}/dinheiro`, HORA = 36e5;
before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const hoje = () => diaEm(agora());
const lancou = (u, centavos, extra = {}) => M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos, texto: "Pix", chave: `x:${randomUUID()}`, em: agora(), ...extra });
const cobranca = (l, extra = {}) => M.Cobranca.create({ empresaId: l.empresa.id, unidadeId: l.unidades[0].id, metodo: "pix", centavos: 10000, codigo: "", situacao: "aberta", idExterno: randomUUID(), venceEm: new Date(+agora() + 24 * HORA), pedidaPorNome: "Sônia", ...extra });
const auditadas = async (acao) => (await M.Auditoria.findAll({ where: { acao }, order: [["id", "ASC"]] })).map((a) => a.detalhe);
const nomes = (l) => l.itens.map((i) => i.unidade.nome);
const MOTIVO = "Conferi com os dois lados.";

test("sem dados: listas vazias, planilhas só com o cabeçalho, e ninguém de fora entra", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), l = await novaEmpresa();
  await l.unidades[0].update({ removidaEm: agora() });
  assert.deepEqual(ok(await n.get(`${D}/saldos`)), { soma: { saldo: 0, devendo: 0, reservado: 0, empresas: 0 }, itens: [], proximo: null, total: 0 });
  assert.deepEqual(ok(await n.get(`${E}/missoes/decididos`)), { itens: [], proximo: null, total: 0 });
  for (const x of ["saldos", "recargas", "faturas"]) assert.equal(String(ok(await n.get(`${D}/${x}.csv`))).trim().split("\r\n").length, 1, x);
  assert.equal(String(ok(await n.get(`${D}/ganho.csv`))).split("\r\n").length, 3);
  for (const rota of ["dinheiro/saldos", "dinheiro/saldos.csv", "dinheiro/recargas.csv", "dinheiro/faturas.csv", "dinheiro/ganho.csv", "missoes/decididos", "motivos"]) for (const quem of [a, l]) assert.equal((await quem.n.get(`${E}/${rota}`)).status, 401, rota);
});

test("saldos: todas as unidades, com a mesma soma do caixa, filtros, busca, ordem e páginas", async () => {
  const { n } = await novaEquipe(), sol = await novaEmpresa({ nome: "Mercado Sol", cnpj: "11222333000181", unidades: ["Centro", "Vila Nova"] }), lua = await novaEmpresa({ nome: "Padaria Lua", unidades: ["Praça", "Antiga"] });
  await lancou(sol.unidades[0], 90000); await lancou(sol.unidades[1], 5000); await lancou(lua.unidades[0], -3000, { tipo: "ajuste" }); await lancou(lua.unidades[1], 1200); await lua.unidades[1].update({ removidaEm: agora() });
  // As duas partes não se cobrem: a unidade tem saldo em uma e deve na outra.
  await lancou(sol.unidades[1], -2000, { tipo: "ajuste", modo: "automatico" });
  await novaMissao({ empresa: sol.empresa, unidade: sol.unidades[0], vagas: 2, pagaAntes: true, taxaPct: 10 });
  const l = ok(await n.get(`${D}/saldos`)), { empresas } = ok(await n.get(`${D}/caixa`));
  assert.deepEqual([l.soma.saldo, l.soma.devendo, l.soma.reservado], [empresas.saldo, empresas.devendo, empresas.reservado]); assert.equal(l.soma.devendo, 50); assert.ok(l.soma.reservado > 0);
  assert.equal(Math.round(l.itens.reduce((t, i) => t + i.saldo * 100, 0)), Math.round((l.soma.saldo - l.soma.devendo) * 100));
  assert.deepEqual(nomes(l), ["Centro", "Vila Nova", "Antiga", "Praça"]); assert.deepEqual([l.itens[0].empresa.cnpj, l.itens[2].unidade.removida, l.itens[0].reservado], ["11222333000181", true, empresas.reservado]);
  const pede = async (q) => nomes(ok(await n.get(`${D}/saldos?${q}`)));
  assert.deepEqual(await pede("ordem=menor"), ["Praça", "Antiga", "Vila Nova", "Centro"]); assert.deepEqual(await pede("ordem=maior&limite=1"), ["Centro"]);
  assert.deepEqual(await pede("situacao=devendo"), ["Vila Nova", "Praça"]); assert.deepEqual(await pede("situacao=comSaldo"), ["Centro", "Vila Nova", "Antiga"]); assert.deepEqual(await pede("situacao=zerado"), []);
  for (const [q, vem] of [["mercado vila", ["Vila Nova"]], ["11.222.333", ["Centro", "Vila Nova"]], ["praca", ["Praça"]], ["nada", []]]) assert.deepEqual(await pede(`busca=${encodeURIComponent(q)}`), vem, q);
  assert.deepEqual(await pede(`empresa=${lua.empresa.id}`), ["Antiga", "Praça"]);
  const baixos = ok(await n.get(`${D}/saldos-baixos`)); assert.deepEqual((await pede("situacao=baixo")).toSorted(), baixos.itens.map((i) => i.unidade.nome).toSorted());
  assert.equal((await n.get(`${D}/saldos?situacao=x`)).status, 400);
});

test("planilhas: a mesma lista da tela, sem fórmula, e cada uma na auditoria", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "=HYPERLINK(1)" }), u = l.unidades[0], a = await novoAutonomo();
  await lancou(u, 50000); await cobranca(l, { informadaEm: agora() }); await cobranca(l, { situacao: "recusada", motivo: "+Não achei o Pix" });
  await M.Fatura.create({ empresaId: l.empresa.id, competencia: "2026-10", vencimento: somarDias(hoje(), -2), fechadaEm: agora(), totalCentavos: 5000, taxaCentavos: 0, situacao: "aberta", regraVersao: 1 });
  await novaMissao({ empresa: l.empresa, unidade: u, emHoras: -30, taxaPct: 10, pessoas: [[a.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 8000 }]] });
  const csv = async (q) => { const t = String(ok(await n.get(`${D}/${q}`))); assert.ok(!/(^|;|\n)"?[=+@]/.test(t), t); return t.split("\r\n").slice(1); };
  const recargas = await csv("recargas.csv"); assert.equal(recargas.length, 2); assert.ok(recargas.some((x) => x.includes("Para conferir"))); assert.equal((await csv("recargas.csv?fase=recusada")).length, 1);
  assert.ok((await csv("saldos.csv"))[0].includes('"500,00"')); assert.ok((await csv("faturas.csv"))[0].includes('"Vencida"'));
  const ganho = await csv("ganho.csv"), { total } = ok(await n.get(`${D}/ganho`)); assert.equal(total, 8); assert.ok(ganho.at(-1).endsWith('"8,00"')); assert.equal(ganho.length, 3);
  assert.deepEqual(await auditadas("recarga.planilha"), [{ linhas: 2, total: 2 }, { fase: "recusada", linhas: 1, total: 1 }]);
  for (const x of ["saldo", "fatura", "ganho"]) assert.equal((await auditadas(`${x}.planilha`)).length, 1, x);
  assert.equal(ok(await n.get(`${E}/auditoria?grupo=dinheiro`)).itens.filter((i) => i.acao.endsWith(".planilha")).length, 5);
});

test("entrada negada: as faltas recentes e a suspensão prevista são as que a decisão aplica", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo(), b = await novoAutonomo(), onde = { empresa: l.empresa, unidade: l.unidades[0] }, em = (h) => new Date(+agora() + h * HORA);
  await novaMissao({ ...onde, emHoras: -50, pessoas: [[a.conta, "falta", { faltaEm: em(-50) }]] }); await novaMissao({ ...onde, emHoras: -24 * 200, pessoas: [[a.conta, "falta", { faltaEm: em(-24 * 200) }]] });
  const negada = { negada: { stage: "revisao", reason: "outro" } }, m = await novaMissao({ ...onde, emHoras: -3, pessoas: [[a.conta, "barrada", negada], [b.conta, "barrada", negada]] });
  const { itens } = ok(await n.get(`${E}/missoes/negadas`)), da = (c) => itens.find((i) => i.person.id === c.conta.id);
  assert.deepEqual([da(a).faltasRecentes, da(a).suspensaoPrevista.dias, da(b).faltasRecentes, da(b).suspensaoPrevista.dias], [1, SUSPENSAO_DIAS[1], 0, SUSPENSAO_DIAS[0]]);
  const caso = ok(await n.get(`${E}/missoes/casos/${da(a).id}`)); assert.deepEqual([caso.faltasRecentes, caso.suspensaoPrevista], [1, da(a).suspensaoPrevista]);
  ok(await n.post(`${E}/missoes/negadas/${da(a).id}/decisao`, { decisao: "falta", motivo: MOTIVO })); ok(await n.post(`${E}/missoes/negadas/${da(b).id}/decisao`, { decisao: "certa", motivo: MOTIVO }));
  const s = await M.Suspensao.findOne({ where: { contaId: a.conta.id } }); assert.equal((s.fimEm - s.inicioEm) / HORA, da(a).suspensaoPrevista.horas);
  assert.equal("faltasRecentes" in ok(await n.get(`${E}/missoes/casos/${da(a).id}`)), false);
  const d = ok(await n.get(`${E}/missoes/decididos`)); assert.deepEqual(d.itens.map((i) => [i.tipo, i.decisao, i.person.id, i.motivo]), [["negadas", "certa", b.conta.id, MOTIVO], ["negadas", "falta", a.conta.id, MOTIVO]]);
  assert.deepEqual([d.itens[0].mission.id, d.itens[0].por.email.length > 0], [m.id, true]);
  assert.equal(ok(await n.get(`${E}/missoes/decididos?conta=${a.conta.id}`)).total, 1); assert.equal(ok(await n.get(`${E}/missoes/decididos?tipo=horas`)).total, 0); assert.equal(ok(await n.get(`${E}/missoes/decididos?busca=${encodeURIComponent(l.empresa.nome)}&limite=1`)).proximo, "1");
});

test("missão cancelada: a ficha diz quando, quem e por quê, e só a equipe lê o motivo", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo(), nova = () => novaMissao({ empresa: l.empresa, unidade: l.unidades[0], pessoas: [[a.conta, "reservada"]] }), [m, muda] = [await nova(), await nova()];
  assert.equal(ok(await n.get(`${E}/missoes/${m.id}`)).cancelamento, null);
  assert.equal((await l.n.delete(`/v1/empresa/missoes/${m.id}`, { motivo: "A loja vai fechar neste dia" })).status, 200); assert.equal((await l.n.delete(`/v1/empresa/missoes/${muda.id}`)).status, 200);
  const c = ok(await n.get(`${E}/missoes/${m.id}`)).cancelamento; assert.deepEqual([c.por, c.motivo, !!c.em], [l.gestor.nome, "A loja vai fechar neste dia", true]);
  assert.equal(ok(await n.get(`${E}/missoes/${muda.id}`)).cancelamento.motivo, "");
  assert.ok(!JSON.stringify([(await a.n.get("/v1/autonomo/missoes")).corpo, (await M.Evento.findAll({ where: { contaId: a.conta.id } }))]).includes("vai fechar"));
  assert.equal(ok(await n.get(`${E}/missoes?quando=canceladas&conta=${a.conta.id}`)).total, 2); assert.equal(ok(await n.get(`${E}/missoes?quando=canceladas&conta=${randomUUID()}`)).total, 0);
});

test("presença em lote: marcas diferentes de uma vez, tudo ou nada, e repetir não muda", async () => {
  const eq = await novaEquipe(), [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], t = await novaTurma(eq), rota = `${E}/turmas/${t.id}/marcas`;
  for (const p of [a, b]) await M.TurmaInscricao.create({ turmaId: t.id, contaId: p.conta.id, situacao: "inscrita", inscritaEm: agora(), regraVersao: 1 });
  adiantar((await M.Turma.findByPk(t.id)).inicioEm - agora() + HORA); const n = (await novaEquipe()).n, m = (p, marca) => ({ conta: p.conta.id, marca }), fica = async () => Object.fromEntries((await M.TurmaInscricao.findAll({ raw: true })).map((i) => [i.contaId, i.situacao]));
  assert.equal((await n.post(rota, { marcas: [m(a, "concluiu"), m(c, "faltou")] })).status, 404); assert.deepEqual(Object.values(await fica()), ["inscrita", "inscrita"]); assert.equal(await M.CursoFeito.count(), 0);
  for (const corpo of [{ marcas: [m(a, "concluiu"), m(a, "faltou")] }, { marcas: [] }, { contas: [a.conta.id], marca: "x" }, { contas: [a.conta.id], marca: "faltou", marcas: [m(b, "faltou")] }]) assert.equal((await n.post(rota, corpo)).status, 400);
  const corpo = { marcas: [m(a, "concluiu"), m(b, "faltou")] }; ok(await n.post(rota, corpo)); ok(await n.post(rota, corpo));
  assert.deepEqual(await fica(), { [a.conta.id]: "concluiu", [b.conta.id]: "faltou" }); assert.equal((await auditadas("turma.marcar")).length, 2); assert.equal(await M.CursoFeito.count(), 1);
  ok(await n.post(rota, { contas: [a.conta.id, b.conta.id], marca: null })); assert.deepEqual(Object.values(await fica()), ["inscrita", "inscrita"]);
});

test("contas: filtros e totais batem, com quem está em mais de um", async () => {
  const eq = await novaEquipe(), { n } = eq, em = agora(), ps = []; for (const nome of ["Ana", "Bia", "Caio", "Davi", "Eva"]) ps.push(await novoAutonomo({ nome }));
  const [, b, c, d, e] = ps, alerta = (extra) => M.Alerta.create({ origem: "documento", alvo: randomUUID(), recusa: "adulterado", nota: "x", trava: true, regraVersao: 1, abertoPor: eq.conta.id, abertoEm: em, ...extra });
  await M.Suspensao.create({ contaId: b.conta.id, motivo: "falta", desde: hoje(), ate: somarDias(hoje(), 2), inicioEm: em, fimEm: new Date(+em + 48 * HORA), regraVersao: 1 }); await alerta({ contaId: b.conta.id }); await alerta({ contaId: c.conta.id, situacao: "limpo" });
  await d.conta.update({ exclusaoPedidaEm: em }); await e.conta.update({ situacao: "desativada" });
  const pede = async (area, q = "") => ok(await n.get(`${E}/contas?area=${area}${q}`)), quem = async (estado) => (await pede("autonomo", `&estado=${estado}`)).itens.map((i) => i.nome);
  const l = await pede("autonomo"); assert.deepEqual(l.totais, { todas: 5, ativas: 2, suspensas: 1, verificacao: 1, saindo: 1, desativadas: 1 }); const bia = l.itens.find((i) => i.nome === "Bia"); assert.deepEqual([bia.emVerificacao, !!bia.suspensaAte], [true, true]);
  for (const [estado, vem] of Object.entries({ ativas: ["Ana", "Caio"], suspensas: ["Bia"], verificacao: ["Bia"], saindo: ["Davi"], desativadas: ["Eva"], bloqueadas: [] })) assert.deepEqual(await quem(estado), vem, estado);
  assert.deepEqual((await pede("autonomo", "&busca=ana&estado=suspensas")).totais.todas, 1);
  const x = await novaEmpresa({ nome: "Sol" }), y = await novaEmpresa({ nome: "Lua" }), z = await novaEmpresa({ nome: "Mar" }); await x.empresa.update({ encerramentoPedidoEm: em }); await y.empresa.update({ situacao: "bloqueada" }); await alerta({ contaId: z.conta.id, empresaId: z.empresa.id });
  const es = await pede("empresa"); assert.deepEqual(es.totais, { todas: 3, ativas: 0, verificacao: 1, saindo: 1, bloqueadas: 1, desativadas: 0 }); assert.equal(es.totais.saindo, ok(await n.get(`${E}/filas`)).filas.encerramentos.quantos);
});

test("ficha da pessoa e da empresa: tudo o que a tela mostra", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol", unidades: ["Centro", "Vila"] }), a = await novoAutonomo({ cep: "93510000" }), onde = { empresa: l.empresa, unidade: l.unidades[0] };
  await sequelize.query("INSERT INTO posicoes_cep (cep, latitude, longitude, cidade, uf, em) VALUES ('93510000', -29.6, -51.1, 'Novo Hamburgo', 'RS', now())");
  await l.unidades[0].update({ cep: "93510-000" }); await a.conta.update({ preferencias: { funcoes: ["padaria", "caixa"] } });
  const m = await novaMissao({ ...onde, emHoras: -30, pessoas: [[a.conta, "finalizada", { notaPessoa: 4 }]] }), p = await M.Participacao.findOne(); await novaMissao({ ...onde, emHoras: -60, pessoas: [[a.conta, "falta", { faltaEm: agora() }]] });
  const g = await M.Ganho.create({ contaId: a.conta.id, participacaoId: p.id, missaoId: m.id, centavos: 8000, repassePrevisto: hoje(), regraVersao: 1 }); await M.Retencao.create({ ganhoId: g.id, motivo: "x", situacao: "analise", texto: "", por: a.conta.id });
  await M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: hoje(), centavos: 4500, taxaCentavos: 0, situacao: "pago", motivo: "", chaveMascarada: "•", idExterno: "pix-x-1" });
  const f = ok(await n.get(`${E}/contas/autonomo/${a.conta.id}`));
  assert.deepEqual([f.cidade, f.foto, f.nota, f.retido, f.recebido, f.ultimasFaltas.length, f.funcoes.map((x) => [x.id, x.feitas])], ["Novo Hamburgo, RS", "", { media: 4, quantas: 1 }, 80, 45, 1, [["caixa", 1], ["padaria", 0]]]);
  await lancou(l.unidades[0], 50000); await novaMissao({ ...onde, vagas: 1, pagaAntes: true }); await l.gestor.update({ vinculo: "procurador" }); await novoGestor(l.empresa, "gerente", l.unidades[1].id);
  const e = ok(await n.get(`${E}/contas/empresa/${l.empresa.id}`)), saldos = ok(await n.get(`${D}/saldos?empresa=${l.empresa.id}`)).itens;
  assert.deepEqual([e.cidade, e.segmento.nome.length > 0, e.unidades[0].endereco, e.unidades[0].reservado, e.unidades[1].reservado], ["Novo Hamburgo, RS", true, "Rua Exemplo, 100", saldos[0].reservado, 0]); assert.equal(e.unidades[0].reservado, 80);
  assert.deepEqual(e.gestores.map((x) => [x.papel, x.vinculo, x.procuracao, x.unidade?.nome ?? null]), [["dono", "procurador", "falta", null], ["gerente", "convidado", null, "Vila"]]);
  assert.equal(ok(await n.get(`${E}/contas?area=autonomo`)).itens[0].cidade, "Novo Hamburgo, RS");
});

test("documentos de uma conta ou de uma empresa, em qualquer situação", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo(), doc = (contaId, tipo, situacao) => M.Documento.create({ contaId, tipo, situacao, pedido: false, motivo: "" });
  await doc(a.conta.id, "rg", "ok"); await doc(l.conta.id, "contrato-social", "analise");
  const pede = async (q) => ok(await n.get(`${E}/documentos?${q}`)).itens.map((i) => i.doc);
  assert.deepEqual([await pede("situacao=todos&conta=" + a.conta.id), await pede("conta=" + a.conta.id), await pede("situacao=todos&empresa=" + l.empresa.id), await pede("situacao=todos&empresa=" + randomUUID())], [["rg"], [], ["contrato-social"], []]);
  assert.deepEqual(ok(await n.get(`${E}/carteiras?situacao=todas&conta=${a.conta.id}`)).itens, []);
});

test("nota contestada: a média de agora e a média sem ela", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo(), b = await novoAutonomo(), onde = { empresa: l.empresa, unidade: l.unidades[0], emHoras: -30 };
  for (const nota of [5, 4, 1]) await novaMissao({ ...onde, pessoas: [[a.conta, "finalizada", { notaPessoa: nota, notaLoja: nota === 1 ? 2 : 0 }]] }); await novaMissao({ ...onde, pessoas: [[b.conta, "finalizada", { notaPessoa: 2 }]] });
  const abre = async (contaId, notaPessoa, extra = {}) => M.Contestacao.create({ tipo: "nota", contaId, participacaoId: (await M.Participacao.findOne({ where: { contaId, notaPessoa } })).id, motivo: "x", texto: "x", situacao: "analise", ...extra });
  await abre(a.conta.id, 1); await abre(b.conta.id, 2);
  const { itens } = ok(await n.get(`${E}/avaliacoes`)); assert.deepEqual(itens.map((i) => i.media), [{ nota: 3.3, quantas: 3, semEsta: { nota: 4.5, quantas: 2 } }, { nota: 2, quantas: 1, semEsta: { nota: 0, quantas: 0 } }]);
  ok(await n.post(`${E}/avaliacoes/${itens[0].id}/decisao`, { aceita: true, resposta: "Retiramos a nota." })); assert.deepEqual(ok(await n.get(`${E}/contas/autonomo/${a.conta.id}`)).nota, { media: 4.5, quantas: 2 });
});

test("motivos prontos: a equipe troca, desligado some, e nada aparece na resposta pública", async () => {
  const { n } = await novaEquipe(), antes = ok(await n.get(`${E}/motivos`)); assert.deepEqual(Object.keys(antes), ["cadastro", "desativarAutonomo", "desativarEmpresa", "bloquearEmpresa"]); assert.equal(antes.cadastro.length, 3);
  await trocarConteudo(n, "motivosDaEquipe", (v) => { v.cadastro[0].nome = "O documento não é seu"; v.cadastro[1].ligado = false; return v; });
  assert.deepEqual(ok(await n.get(`${E}/motivos`)).cadastro.map((m) => m.nome), ["O documento não é seu", "Já existe outra conta com estes dados"]);
  assert.ok(!JSON.stringify(ok(await n.get("/v1/config"))).includes("O documento não é seu"));
  assert.equal(ok(await n.get(`${E}/auditoria?grupo=comunidade`)).total, 0);
});

test("com 5 ou 60 itens, as listas fazem o mesmo número de consultas", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), rotas = [`${D}/saldos?limite=100`, `${E}/missoes/negadas?limite=100`, `${E}/contas?area=autonomo&limite=100`, `${E}/avaliacoes?limite=100`];
  const encher = async (quantos) => { for (let i = 0; i < quantos; i += 1) {
    const a = await novoAutonomo(), u = await M.Unidade.create({ empresaId: l.empresa.id, nome: `U${randomUUID().slice(0, 6)}`, endereco: "Rua Exemplo, 100" }); await lancou(u, 1000);
    await novaMissao({ empresa: l.empresa, unidade: u, emHoras: -3, pessoas: [[a.conta, "barrada", { negada: { stage: "revisao" }, notaPessoa: 3 }]] });
    await M.Contestacao.create({ tipo: "nota", contaId: a.conta.id, participacaoId: (await M.Participacao.findOne({ where: { contaId: a.conta.id } })).id, motivo: "x", texto: "x", situacao: "analise" });
  } };
  const medir = async () => { const r = []; for (const rota of rotas) r.push((await contarConsultas(async () => ok(await n.get(rota))))[1]); return r; };
  await encher(5); await medir(); const antes = await medir(); await encher(55); assert.deepEqual(await medir(), antes);
  assert.equal(ok(await n.get(rotas[0])).total, 61);
});
