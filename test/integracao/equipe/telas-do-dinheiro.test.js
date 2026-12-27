/** O que as páginas de dinheiro do admin mostram e a API não dizia: contas do filtro inteiro, motivos, horas, o que voltou com a taxa e o valor de cada ação. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { TAREFA_NOME } from "../../../src/features/equipe-painel/tarefas-nomes.js";
import { TAREFAS } from "../../../src/queues/tarefas.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, somarDias, subir } from "../../apoio/index.js";

const E = "/v1/equipe", D = `${E}/dinheiro`, HORA = 36e5;
before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const dia = (n = 0) => somarDias(diaEm(agora()), n), daqui = (h) => new Date(+agora() + h * HORA);
const pix = (a, extra = {}) => M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: dia(), centavos: 8000, taxaCentavos: 0, situacao: "enviando", motivo: "", chaveMascarada: "•••4725", idExterno: `pix-${randomUUID()}-1`, regraVersao: 1, ...extra });
const gateway = async () => ({ modo: "automatico", esperaDesde: agora(), provedor: "efi", credencialId: (await M.CredencialGateway.create({ provedor: "efi", ambiente: "teste", valoresCifrados: Buffer.from("x"), finais: {}, contaIndice: "x", certificadoDe: agora(), certificadoAte: agora() })).id });
const recarga = (l, extra = {}) => M.Cobranca.create({ empresaId: l.empresa.id, unidadeId: l.unidades[0].id, metodo: "pix", centavos: 10000, codigo: "", situacao: "aberta", idExterno: randomUUID(), venceEm: daqui(24), pedidaPorNome: "Sônia", ...extra });
const fatura = (l, extra = {}) => M.Fatura.create({ empresaId: l.empresa.id, competencia: "2026-10", vencimento: dia(-2), fechadaEm: agora(), totalCentavos: 5000, taxaCentavos: 0, situacao: "aberta", regraVersao: 1, ...extra });
/** Uma missão feita por `a`, com o ganho confirmado. */
async function trabalhou(l, a, centavos = 8000, extra = {}) {
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -48, pessoas: [[a.conta, "finalizada", { horasOkEm: agora(), valorCentavos: centavos }]], ...extra });
  const p = await M.Participacao.findOne({ where: { missaoId: m.id, contaId: a.conta.id } });
  return { m, p, g: await M.Ganho.create({ contaId: a.conta.id, participacaoId: p.id, missaoId: m.id, centavos, repassePrevisto: dia(3), regraVersao: 1 }) };
}

test("Pix para fazer: a aba inteira de uma vez, pelo prazo, com pessoas e taxas, sem o que o automático ainda vai enviar", async () => {
  const { n } = await novaEquipe(), [a, b, c] = [await novoAutonomo({ nome: "Ana" }), await novoAutonomo({ nome: "Bia" }), await novoAutonomo({ nome: "Caio" })], efi = await gateway();
  await pix(a, { dia: dia(2) }); await pix(a, { tipo: "antecipado", previstoEm: daqui(-1), centavos: 7840, taxaCentavos: 160 }); await pix(b, { ...efi, esperaMotivo: "limite" });
  for (const d of [0, 1]) await pix(c, { ...efi, dia: dia(d), esperaMotivo: "fila" });
  const r = ok(await n.get(`${D}/repasses?fila=paraFazer&ordem=prazo`));
  assert.deepEqual([r.total, r.soma, r.taxas, r.pessoas], [3, 238.4, 1.6, 2]);
  assert.deepEqual(r.itens.map((i) => [i.nome, i.early]), [["Ana", true], ["Bia", false], ["Ana", false]]);
  assert.deepEqual(r.itens.map((i) => [i.voltou, i.taxaVoltou, i.falhouEm]), Array(3).fill([0, 0, null]), "sempre vêm: sem eles a conta da tela dá NaN");
  const { filas } = ok(await n.get(`${E}/filas`));
  assert.equal(r.total, filas.pixDaSemana.quantos + filas.antecipacoes.quantos + filas.pixParados.quantos); assert.equal(filas.paraFazer, undefined, "não é fila nova: contaria duas vezes");
});

test("Pix que voltou em parte: a conta da tela fecha com as missões do envio, e a taxa que voltou aparece", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo();
  const r = await pix(a, { tipo: "antecipado", centavos: 14700, taxaCentavos: 300, situacao: "pago", pagoEm: agora() });
  for (const centavos of [9000, 6000]) await (await trabalhou(l, a, centavos)).g.update({ repasseId: r.id });
  const conferir = async (voltou) => {
    const x = ok(await n.get(`${D}/repasses/${r.id}`)), c = (v) => Math.round(v * 100);
    assert.equal(x.voltou, voltou); assert.deepEqual(x.items.map((i) => i.pay).sort((p, q) => q - p), [90, 60]);
    assert.equal(x.items.reduce((t, i) => t + c(i.pay), 0) - c(x.fee) - c(x.voltou) - c(x.taxaVoltou), c(x.total)); assert.ok(x.items.every((i) => i.start >= 0 && i.hours > 0));
    return x;
  };
  ok(await n.post(`${D}/repasses/${r.id}/devolvido`, { motivo: "O banco devolveu uma parte", valor: 49 })); assert.equal((await conferir(49)).taxaVoltou, 1);
  ok(await n.post(`${D}/repasses/${r.id}/devolvido`, { motivo: "Voltou mais uma parte", valor: 98 })); assert.equal((await conferir(98)).taxaVoltou, 2);
  ok(await n.post(`${D}/repasses/${r.id}/devolvido`, { motivo: "Voltou o resto do Pix" }));
  const [f] = ok(await n.get(`${D}/repasses`)).itens; assert.equal(f.situacao, "falhou"); assert.ok(f.falhouEm);
  ok(await n.post(`${D}/repasses/${r.id}/reenviar`)); const de = ok(await n.get(`${D}/repasses/${r.id}`)); assert.deepEqual([de.situacao, de.voltou, de.taxaVoltou], ["enviando", 0, 0]);
});

test("Pagar à mão: 5 letras bastam, como a tela diz", async () => {
  const dono = await novaEquipe({ dono: true }), a = await novoAutonomo(), r = await pix(a, { ...(await gateway()), esperaMotivo: "limite" });
  assert.equal((await dono.n.post(`${D}/repasses/${r.id}/assumir`, { senha: SENHA, motivo: "Oi" })).corpo.campo, "motivo");
  assert.equal((await dono.n.post(`${D}/repasses/${r.id}/assumir`, { senha: SENHA, motivo: "Banco" })).corpo.error, "senha-incorreta", "passou do motivo: a conta de teste não tem esta senha");
});

test("sem chave: a lista para em 100, e o total conta todos", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo({ pixCifrado: null }), b = await novoAutonomo({ pixCifrado: null });
  assert.deepEqual(ok(await n.get(`${D}/repasses/semana`)).semChaveTotal, { quantos: 0, total: 0 });
  await trabalhou(l, a, 8000); await trabalhou(l, a, 1000); await trabalhou(l, b, 500);
  const s = ok(await n.get(`${D}/repasses/semana`)); assert.deepEqual(s.semChaveTotal, { quantos: 2, total: 95 }); assert.deepEqual(s.semChave.map((x) => x.total), [90, 5]);
});

test("Recargas: contagem de cada situação, soma do que chegou, encerradas juntas e a que vence antes primeiro", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), o = await novaEmpresa({ nome: "Lua" });
  await recarga(l, { informadaEm: agora() }); await recarga(l, { venceEm: daqui(9), centavos: 200 }); await recarga(o, { venceEm: daqui(3), centavos: 100 });
  await recarga(l, { situacao: "paga", recebidoCentavos: 8000, conferidaEm: agora() }); await recarga(o, { situacao: "paga", recebidoCentavos: 10000, conferidaEm: agora() });
  await recarga(l, { situacao: "recusada", motivo: "x", conferidaEm: agora() }); await recarga(l, { situacao: "cancelada" }); await recarga(l, { venceEm: daqui(-1) });
  const r = ok(await n.get(`${D}/recargas?fase=encerradas`));
  assert.deepEqual([r.total, r.empresas, r.soma], [5, 2, { pedido: 500, chegou: 180, pagas: 2 }]); assert.deepEqual(new Set(r.itens.map((i) => i.fase)), new Set(["diferente", "confirmada", "recusada", "cancelada", "vencida"]));
  assert.deepEqual(r.fases, { aguardando: 2, conferencia: 1, confirmada: 1, diferente: 1, recusada: 1, vencida: 1, cancelada: 1 });
  assert.deepEqual(ok(await n.get(`${D}/recargas?fase=aguardando`)).itens.map((i) => i.valor), [1, 2]);
  assert.equal(ok(await n.get(`${D}/recargas?busca=lua`)).fases.diferente, 0, "a contagem segue a busca"); assert.equal(ok(await n.get(`${D}/recargas?fase=conferencia`)).total, ok(await n.get(`${E}/filas`)).filas.recargas.quantos);
});

test("Extrato: diz o que a equipe pôs e o que veio de cobrança contestada", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), u = l.unidades[0], por = (tipo, chave) => M.Movimento.create({ unidadeId: u.id, tipo, centavos: 100, texto: "x", chave, em: agora() });
  ok(await n.post(`${D}/unidades/${u.id}/saldo`, { valor: 50, motivo: "Combinado por telefone" }, { "idempotency-key": "chave-de-teste" }), 201);
  await por("recarga", "recarga:1"); await por("estorno", `contestacao:${randomUUID()}`);
  const { itens } = ok(await n.get(`${D}/empresas/${l.empresa.id}/movimentos`));
  assert.deepEqual(itens.map((i) => [i.kind, i.origem]).sort(), [["estorno", "contestacao"], ["recarga", ""], ["recarga", "equipe"]].sort());
});

test("Faturas: CNPJ, o que falta em reais, bloqueio, busca e somas do filtro", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Padaria São João" }), o = await novaEmpresa({ nome: "Lua", situacao: "bloqueada", bloqueioOrigem: "divida", motivo: "Fatura atrasada" });
  await fatura(l); await fatura(l, { competencia: "2026-09", situacao: "paga", pagaEm: agora(), notaFiscal: "NF-77", vencimento: dia(-30) }); await fatura(o, { vencimento: dia(5), totalCentavos: 700 });
  const v = ok(await n.get(`${D}/faturas`)); assert.deepEqual([v.total, v.soma, v.faltam, v.empresas], [1, 50, 50, 1]);
  assert.deepEqual([v.itens[0].falta, v.itens[0].left, v.itens[0].empresa.cnpj, v.itens[0].bloqueio], [50, -2, l.empresa.cnpj, { bloqueada: false, origem: null, motivo: "" }]);
  const e = ok(await n.get(`${D}/faturas?situacao=emDia`)); assert.deepEqual([e.total, e.itens[0].bloqueio], [1, { bloqueada: true, origem: "divida", motivo: "Fatura atrasada" }]);
  const t = ok(await n.get(`${D}/faturas?situacao=todas`)); assert.deepEqual([t.soma, t.faltam, t.empresas], [107, 57, 2]);
  for (const [busca, total] of [["sao joao", 2], ["nf-77", 1], ["ninguem", 0]]) assert.equal(ok(await n.get(`${D}/faturas?situacao=todas&busca=${encodeURIComponent(busca)}`)).total, total, busca);
});

test("Retidos: o valor da missão, o desconto e os dois motivos continuam depois da decisão", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), a = await novoAutonomo({ nome: "José Ávila" }), b = await novoAutonomo({ nome: "Bia" });
  const [x, y] = [await trabalhou(l, a), await trabalhou(l, b, 6000)], ids = [];
  for (const w of [x, y]) ids.push(ok(await n.post(`${D}/ganhos/${w.g.id}/reter`, { motivo: "As horas não batem" }), 201).id);
  const antes = ok(await n.get(`${D}/retidos`)); assert.deepEqual([antes.total, antes.soma, antes.pessoas], [2, 140, 2]); assert.deepEqual([antes.itens[0].valor, antes.itens[0].item.hours, antes.itens[0].desconto], [80, 4, 0]); assert.ok(antes.itens[0].item.start >= 0);
  ok(await n.post(`${D}/retidos/${ids[0]}/descontar`, { desconto: 20, motivo: "Trabalhou uma hora a menos" })); ok(await n.post(`${D}/retidos/${ids[1]}/liberar`));
  const r = ok(await n.get(`${D}/retidos?situacao=fechados`)); assert.deepEqual([r.total, r.soma, r.ficaram], [2, 140, 120]);
  const d = r.itens.find((i) => i.id === ids[0]); assert.deepEqual([d.valor, d.desconto, d.ficou, d.motivoDeReter, d.porque, d.item.hours], [80, 20, 60, "As horas não batem", "Trabalhou uma hora a menos", 4]);
  assert.equal(ok(await n.get(`${D}/retidos?situacao=todos&busca=jose sol`)).total, 1);
});

test("Contestados: os dois tipos juntos, com horas, unidade, quem é e a contagem de cada botão", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol", unidades: ["Vila Nova"] }), a = await novoAutonomo({ nome: "Ana" }), { g, m, p } = await trabalhou(l, a), f = await fatura(l);
  const item = await M.FaturaItem.create({ faturaId: f.id, missaoId: m.id, participacaoId: p.id, minutos: 240, centavos: 8800, texto: "" });
  await M.Contestacao.create({ tipo: "ganho", contaId: a.conta.id, ganhoId: g.id, motivo: "Horas", texto: "x", situacao: "analise" });
  const c = await M.Contestacao.create({ tipo: "fatura", contaId: l.conta.id, empresaId: l.empresa.id, faturaId: f.id, faturaItemId: item.id, motivo: "Saiu cedo", texto: "x", situacao: "analise" });
  const r = ok(await n.get(`${D}/contestacoes?tipo=todos`)); assert.deepEqual([r.total, r.tipos], [2, { ganho: 1, fatura: 1 }]);
  for (const i of r.itens) assert.deepEqual([i.hours, i.unidade.nome, i.empresa.nome], [4, "Vila Nova", "Sol"], i.tipo);
  assert.equal(r.itens[0].conta, a.conta.id); assert.equal(r.itens[1].valor, 88); assert.deepEqual(ok(await n.get(`${D}/contestacoes`)).tipos, r.tipos, "a contagem não muda com o tipo escolhido");
  ok(await n.post(`${D}/contestacoes/${c.id}/decisao`, { decisao: "aceitar", credito: 22, resposta: "A pessoa saiu mais cedo" }));
  const d = ok(await n.get(`${D}/contestacoes?tipo=todos&situacao=fechadas`)); assert.deepEqual([d.total, d.credito], [1, 22]); assert.ok(d.itens[0].respondidaEm); assert.equal(ok(await n.get(`${D}/contestacoes?tipo=todos&situacao=todas&busca=vila`)).total, 2);
});

test("Ganho por mês: missões, pedidos e total de cada um", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo(); await trabalhou(l, a, 8000, { taxaPct: 10 }); await pix(a, { tipo: "antecipado", situacao: "pago", pagoEm: agora(), taxaCentavos: 160 });
  const g = ok(await n.get(`${D}/ganho`)); assert.equal(g.porMes.length, 1); const [m] = g.porMes;
  assert.deepEqual([m.quantas, m.pedidos, m.total], [g.missoes.quantas, g.antecipacoes.quantas, g.total]); assert.deepEqual([m.quantas, m.pedidos], [1, 1]);
});

test("Últimas ações: cada uma diz de quem é e quanto, sem depender do nome que a ação deu ao valor", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), a = await novoAutonomo({ nome: "Ana" }), c = await recarga(l, { informadaEm: agora() }), w = await trabalhou(l, a);
  ok(await n.post(`${D}/recargas/${c.id}/confirmar`, { recebido: 90 }));
  const { id } = ok(await n.post(`${D}/ganhos/${w.g.id}/reter`, { motivo: "As horas não batem" }), 201); ok(await n.post(`${D}/retidos/${id}/descontar`, { desconto: 20, motivo: "Trabalhou uma hora a menos" }));
  const d = await M.Dica.create({ contaId: a.conta.id, assunto: "", texto: "x", situacao: "analise" }), eu = (await M.Conta.findOne({ where: { tipo: "equipe" } })).id;
  for (const x of [d.id, randomUUID()]) await M.Auditoria.create({ contaId: eu, acao: "dica.publicar", alvo: x, detalhe: {}, em: agora() });
  const r = ok(await n.get(`${E}/auditoria?limite=7`)).itens.map((i) => [i.acao, i.nome, i.valor]);
  assert.deepEqual(r, [["dica.publicar", "", null], ["dica.publicar", "Ana", null], ["retido.descontar", "Ana", 20], ["retido.reter", "Ana", 80], ["recarga.confirmar", "Sol", 90]]);
});

test("Tarefa automática parada: a tela recebe um nome que qualquer pessoa entende", async () => {
  assert.deepEqual(TAREFAS.map((t) => t.nome).filter((nome) => !TAREFA_NOME[nome]), []);
  const { sequelize } = await import("../../../src/models/index.js"), { n } = await novaEquipe();
  await sequelize.query("INSERT INTO tarefas (nome, ultima_em, ok, erro) VALUES ('lembretes', now(), false, 'x')");
  assert.deepEqual(ok(await n.get(`${E}/painel`)).tarefasComFalha.map((t) => t.titulo), ["lembretes das missões"]);
});

// 27/12/2026: a tela só recebia o mês de agora, e dizia "Este é o primeiro mês" com ganho nos meses de antes.
test("Ganho: o histórico traz todos os meses, e só quando pedido; o período continua sendo o de agora", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo(), dias = [0, 40, 100], mes = (d) => diaEm(new Date(+agora() - d * 864e5)).slice(0, 7);
  for (const d of dias) { const { p } = await trabalhou(l, a, 8000, { taxaPct: 10 }); await p.update({ horasOkEm: new Date(+agora() - d * 864e5) }); }
  await pix(a, { tipo: "antecipado", situacao: "pago", pagoEm: new Date(+agora() - 100 * 864e5), taxaCentavos: 160 });
  const g = ok(await n.get(`${D}/ganho?historico=sim`)), sem = ok(await n.get(`${D}/ganho`));
  assert.deepEqual(g.historico.map((m) => [m.mes, m.total, m.quantas, m.pedidos]), [[mes(100), 9.6, 1, 1], [mes(40), 8, 1, 0], [mes(0), 8, 1, 0]]); assert.equal(g.total, 8); assert.deepEqual(g.porMes, sem.porMes); assert.equal("historico" in sem, false);
  assert.equal((await n.get(`${D}/ganho?historico=1`)).status, 400);
});

// 27/12/2026: um Pix antigo, sem o id de envio, respondia "Algo deu errado do nosso lado" em Mandar de novo.
test("Mandar de novo: Pix sem id de envio ganha o primeiro e volta para a fila", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), a = await novoAutonomo(), { g } = await trabalhou(l, a), r = await pix(a, { situacao: "pago", pagoEm: agora() }); await g.update({ repasseId: r.id });
  ok(await n.post(`${D}/repasses/${r.id}/devolvido`, { motivo: "Conta encerrada" })); await r.reload(); assert.equal(r.situacao, "falhou"); await r.update({ idExterno: null });
  ok(await n.post(`${D}/repasses/${r.id}/reenviar`)); await r.reload(); assert.deepEqual([r.situacao, r.idExterno], ["enviando", `pix-${r.id}-1`]);
});
