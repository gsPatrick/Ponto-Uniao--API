import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { conferirPendentes } from "../../../src/features/pagamentos/conferir.service.js";
import { existeSimulacao } from "../../../src/features/pagamentos/simular.service.js";
import { avisarVencimentos, bloquearAtrasadas } from "../../../src/features/faturas/bloqueio.service.js";
import { dinheiroBase } from "../../../src/features/faturas/faturas-base.service.js";
import { fecharFaturas } from "../../../src/features/faturas/fechar-faturas.service.js";
import { ganhosBase } from "../../../src/features/ganhos/ganhos-base.service.js";
import { fecharRepasses } from "../../../src/features/ganhos/repasse-semanal.service.js";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { assinar, modoDe, simulado, zerarSimulado } from "../../../src/providers/pagamentos/index.js";
import { cifrarTexto, decifrarTexto, guardarSenha } from "../../../src/utils/cripto.js";
import { mesMais, proximoRepasse } from "../../../src/utils/calendario.js";
import { planilha, Valor } from "../../../src/utils/planilha.js";
import { tipoDaChave } from "../../../src/utils/pix.js";
import { centavosDe, combinado, minutosTrabalhados } from "../../../src/utils/horas.js";
import { COMBINADO_CENTAVOS, GANHO } from "../../../src/utils/valor-sql.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, instante, mesDe } from "../../../src/utils/tempo.js";
import { contarConsultas, descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, SENHA, somarDias, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const hoje = () => diaEm(agora());
const irPara = (dia, minutos = 720) => adiantar(instante(dia, minutos) - agora());
const irParaDia1 = () => irPara(`${mesMais(mesDe(hoje()), 1)}-01`);
/** Missão feita e com as horas confirmadas: vira ganho, como em produção. */
async function feita(loja, quem, { emHoras = -30, minutos, unidade = loja.unidades[0], ...extra } = {}) {
  const m = await novaMissao({ empresa: loja.empresa, unidade, emHoras, pessoas: [[quem.conta, "presente"]], ...extra });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, quem.conta.id), minutos ?? m.duracaoMin, { por: loja.conta.id, acao: "horas" }, t));
  return m;
}
const avisoBanco = (dados, assinatura) => { const b = JSON.stringify(dados); return navegador().post("/v1/pagamentos/aviso", dados, { "x-assinatura": assinatura ?? assinar(b) }); };
/** Uma fatura fechada, já no dia 1 do mês seguinte. */
async function comFatura({ missoes = 1, ...extra } = {}) {
  const [loja, a] = [await novaEmpresa(extra), await novoAutonomo()];
  await irPara(`${mesMais(mesDe(hoje()), 1)}-10`);
  for (let i = 0; i < missoes; i++) await feita(loja, a, { emHoras: -30 - i * 5 });
  await loja.n.get("/v1/empresa/saldo"); await irParaDia1(); await fecharFaturas(); await loja.n.get("/v1/empresa/saldo"); // a sessão vence sem uso, e no começo do mês daqui até o bloqueio passa do prazo
  return { loja, a, fatura: await M.Fatura.findOne({ where: { empresaId: loja.empresa.id } }) };
}

test("datas, chave Pix, planilha e modo simulado", () => {
  assert.deepEqual(["2026-12-24", "2026-12-25", "2026-12-26"].map((d) => proximoRepasse(d)), ["2026-12-28", "2027-01-04", "2027-01-04"]);
  assert.equal(mesMais("2026-01", -1), "2025-12"); assert.equal(mesMais("2026-12", 1), "2027-01");
  assert.equal(tipoDaChave("52998224725", "52998224725"), "cpf"); assert.equal(tipoDaChave("(11) 91234-5678", "52998224725"), "celular");
  const csv = planilha(["A", "B"], [["=1+1", new Valor(-150)], ["@x \"y\"", " +2"], ["\t=cmd", "Loja; Centro"]]);
  assert.equal(csv, "\ufeffA;B\r\n\"'=1+1\";\"-1,50\"\r\n\"'@x \"\"y\"\"\";\"' +2\"\r\n\"'\t=cmd\";\"Loja; Centro\"");
  assert.throws(() => modoDe({ producao: true }), /PAGAMENTOS_MODO/); assert.throws(() => modoDe({ producao: true, PAGAMENTOS_MODO: "simulado" }), /fornecedor/);
  assert.equal(modoDe({ producao: false }), "simulado"); assert.equal(existeSimulacao({ producao: true }), false);
});

test("a conta do valor no banco é idêntica à de horas.js, segundo por segundo", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(), casos = [];
  for (let i = 0; i < 200; i++) {
    const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -300 + i, horas: 1 + (i % 15) / 2, centavos: 1700 + i * 7 });
    casos.push({ missaoId: m.id, contaId: a.conta.id, situacao: "finalizada", ...(i % 4 && { extraMin: 60, extraEstado: ["pedida", "aceita", "recusada"][i % 3] }), entradaEm: new Date(+m.inicioEm + (i % 40 - 20) * 6e4 + i * 1500), saidaEm: i % 9 ? new Date(+m.fimEm - (i % 70 - 25) * 6e4 + i * 7500) : null });
  }
  await M.Participacao.bulkCreate(casos);
  const ps = await M.Participacao.findAll({ include: { model: M.Missao, as: "missao" } });
  const [linhas] = await M.sequelize.query(`SELECT p.id, ${GANHO} AS ganho, ${COMBINADO_CENTAVOS} AS cheio FROM participacoes p JOIN missoes m ON m.id = p.missao_id`); const banco = new Map(linhas.map((l) => [l.id, l]));
  for (const p of ps) assert.deepEqual([banco.get(p.id).ganho, banco.get(p.id).cheio], [centavosDe(minutosTrabalhados(p.missao, p), p.missao.valorHoraCentavos), centavosDe(combinado(p.missao, p), p.missao.valorHoraCentavos)]);
});

test("ganhos: vazio, com a loja, confirmado, retido, reservado e antecipado", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  const vazio = (await a.n.get("/v1/autonomo/ganhos")).corpo;
  assert.deepEqual([vazio.items, vazio.ready, vazio.received, vazio.falhou, vazio.pix], [[], 0, { total: 0, n: 0 }, null, "•••4725"]);
  const m1 = await feita(loja, a, { minutos: 229 });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -40, pessoas: [[a.conta, "finalizada"]] });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 0.5, pessoas: [[a.conta, "confirmada", { extraMin: 60, extraEstado: "aceita" }]] });
  const g = (await a.n.get("/v1/autonomo/ganhos")).corpo;
  assert.deepEqual([g.ready, g.waiting, g.held, g.booked], [76.33, 80, 0, { total: 100, n: 1 }]);
  assert.deepEqual(g.next, { date: proximoRepasse(hoje()), total: 76.33, later: [], items: [{ id: m1.id, key: m1.id, mission: m1.id, role: "caixa", place: loja.empresa.nome, date: m1.dia, pay: 76.33, hours: 229 / 60, repasse: proximoRepasse(hoje()), due: proximoRepasse(hoje()) }] });
  assert.deepEqual((await ganhosBase(a.conta.id)), { next: g.next, paid: [], advances: [], holds: [], descontados: [], falhou: null });
});

test("antecipar: prévia, só o permitido, dois pedidos juntos e a mesma chave de repetição", async () => {
  const [loja, a, b] = [await novaEmpresa(), await novoAutonomo(), await novoAutonomo()];
  const [m1, m2] = [await feita(loja, a), await feita(loja, a, { emHoras: -50 })];
  const dela = await feita(loja, b);
  const aberta = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -60, pessoas: [[a.conta, "finalizada"]] });
  const previa = (await a.n.get(`/v1/autonomo/antecipacoes/previa?missoes=${m1.id}`)).corpo;
  assert.deepEqual([previa.total, previa.fee, previa.net, previa.pix], [80, 1.6, 78.4, "•••4725"]);
  assert.equal((await a.n.get("/v1/autonomo/antecipacoes/previa")).corpo.total, 160);
  const pedir = (ids, h) => a.n.post("/v1/autonomo/antecipacoes", { missoes: ids }, h);
  assert.equal((await pedir([dela.id])).status, 404); assert.equal((await pedir([aberta.id])).corpo.error, "nao-confirmada");
  assert.equal((await pedir([])).status, 400); assert.equal((await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m1.id], valor: 9999 })).status, 400);
  const rs = await Promise.all([pedir([m1.id]), pedir([m1.id])]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409]); assert.equal(simulado.envios.length, 1); assert.equal(simulado.envios[0].centavos, 7840);
  const feito = rs.find((r) => r.status === 201).corpo;
  assert.deepEqual([feito.situacao, feito.total, feito.week, feito.items[0].mission], ["pago", 78.4, proximoRepasse(hoje()), m1.id]);
  const chave = { "idempotency-key": "k1" };
  const [x, y] = [await pedir([m2.id], chave), await pedir([m2.id], chave)];
  assert.equal(x.status, 201); assert.deepEqual(y.corpo, x.corpo); assert.equal(simulado.envios.length, 2);
  assert.equal((await a.n.get("/v1/autonomo/ganhos")).corpo.advanced, 160);
  assert(enviados.some((e) => e.para === a.conta.email && /Pix/.test(e.assunto)));
  assert.equal((await pedir([m1.id])).corpo.error, "ja-paga");
});

test("repasse semanal: rodar duas vezes, juntas ou depois, paga uma vez só", async () => {
  const [loja, a, b] = [await novaEmpresa(), await novoAutonomo(), await novoAutonomo({ pixCifrado: null })];
  const m = await feita(loja, a); await feita(loja, a, { emHoras: -50 }); await feita(loja, b);
  await irPara(proximoRepasse(hoje()));
  await Promise.all([fecharRepasses(), fecharRepasses()]); await fecharRepasses();
  assert.deepEqual(simulado.envios.map((e) => e.centavos), [16000]); assert.equal(await M.Repasse.count(), 1);
  const depois = await feita(loja, a, { emHoras: -20 });
  await fecharRepasses(); assert.equal(simulado.envios.length, 1, "a hora confirmada depois espera a próxima sexta");
  adiantar(864e5); await fecharRepasses(); assert.equal(simulado.envios.length, 1, "no sábado também");
  const base = await ganhosBase(a.conta.id);
  assert.equal(base.paid.length, 1); assert(base.paid[0].items.some((i) => i.mission === m.id)); assert.equal(base.paid[0].items[0].hours, base.paid[0].items[0].pay / 20); assert.deepEqual(base.next.items.map((i) => i.mission), [depois.id]);
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, tipo: "pix" } }), 1);
  assert.equal((await ganhosBase(b.conta.id)).next.items.length, 1, "sem chave, o valor espera");
});

test("Pix que cai no meio: nunca envia duas vezes, e só reenvia o que o banco não recebeu", async () => {
  const [loja, a, b] = [await novaEmpresa(), await novoAutonomo(), await novoAutonomo()];
  const [m1, m2] = [await feita(loja, a), await feita(loja, b)];
  simulado.pix = "cair-depois";
  const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m1.id] }); assert.deepEqual([r.status, r.corpo.situacao], [201, "enviando"]);
  simulado.pix = "cair-antes";
  assert.equal((await b.n.post("/v1/autonomo/antecipacoes", { missoes: [m2.id] })).corpo.situacao, "enviando");
  assert.equal(simulado.envios.length, 1);
  simulado.pix = "pago"; await conferirPendentes(); assert.equal(simulado.envios.length, 1, "cedo demais para perguntar");
  adiantar(5 * 6e4); await Promise.all([conferirPendentes(), conferirPendentes()]);
  assert.equal(simulado.envios.length, 2); assert.equal(new Set(simulado.envios.map((e) => e.id)).size, 2);
  assert.equal(await M.Repasse.count({ where: { situacao: "pago" } }), 2);
});

test("Pix recusado devolve o valor; a equipe reenvia; aviso fora de ordem não duplica", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()];
  const m = await feita(loja, a);
  simulado.pix = "falhou";
  const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] }); assert.deepEqual([r.status, r.corpo.error], [502, "pix-falhou"]);
  const g = (await a.n.get("/v1/autonomo/ganhos")).corpo; assert.deepEqual([g.ready, g.received.n, g.falhou.situacao], [80, 0, "falhou"]);
  const b = await ganhosBase(a.conta.id); assert.deepEqual([b.falhou.id, b.falhou.total, b.advances.length, b.next.items[0].mission], [g.falhou.id, g.falhou.total, 0, m.id], "o aviso e o valor de volta já vêm na abertura");
  const { itens: [f] } = (await eq.n.get("/v1/equipe/dinheiro/repasses")).corpo; assert.equal(f.nome, a.autonomo.nome);
  simulado.pix = "enviando";
  const de = await eq.n.post(`/v1/equipe/dinheiro/repasses/${f.id}/reenviar`); assert.deepEqual([de.status, de.corpo.situacao], [200, "enviando"]);
  assert.equal((await eq.n.post(`/v1/equipe/dinheiro/repasses/${f.id}/reenviar`)).status, 409);
  const aviso = { tipo: "pix", id: de.corpo.idBanco, situacao: "pago", centavos: 7840 };
  assert.equal((await avisoBanco({ ...aviso, centavos: 8000 })).corpo.resultado, "divergente");
  assert.equal((await avisoBanco(aviso)).corpo.resultado, "pago"); assert.equal((await avisoBanco(aviso)).corpo.resultado, "repetido");
  simulado.pixes.get(de.corpo.idBanco).situacao = "falhou";
  assert.equal((await avisoBanco({ ...aviso, situacao: "falhou" })).corpo.resultado, "ignorado");
  assert.equal((await avisoBanco({ ...aviso, id: f.idBanco })).corpo.resultado, "ignorado", "o id da tentativa velha não vale mais");
  assert.equal((await M.Ganho.findOne()).repasseId, f.id); assert.equal((await a.n.get("/v1/autonomo/ganhos")).corpo.ready, 0);
});

test("o banco diz que falhou e depois que pagou: junta de novo, ou acusa se já saiu em outro", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()];
  const m = await feita(loja, a);
  simulado.pix = "falhou"; await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] });
  const velho = await M.Repasse.findOne(); const aviso = { tipo: "pix", id: velho.idExterno, situacao: "pago", centavos: 7840 };
  assert.equal((await avisoBanco(aviso)).corpo.resultado, "pago"); assert.equal((await M.Ganho.findOne()).repasseId, velho.id);
  const m2 = await feita(loja, a, { emHoras: -60 });
  await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m2.id] }); const outro = await M.Repasse.findOne({ where: { situacao: "falhou" } });
  simulado.pix = "pago"; await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m2.id] });
  assert.equal((await avisoBanco({ ...aviso, id: outro.idExterno })).corpo.resultado, "divergente");
  assert.deepEqual((await eq.n.get("/v1/equipe/dinheiro/problemas")).corpo.itens.map((p) => p.tipo), ["pix-em-dobro"]);
  // Resolvido sai da lista, uma linha só no registro, mesmo com dois toques; o que não é problema não some.
  const P = "/v1/equipe/dinheiro/problemas", [{ id }] = (await eq.n.get(P)).corpo.itens, feitos = await Promise.all([1, 2].map(() => eq.n.post(`${P}/${id}/resolvido`)));
  assert.deepEqual(feitos.map((r) => r.status), [200, 200]); assert.deepEqual((await eq.n.get(P)).corpo, { ...(await eq.n.get(P)).corpo, total: 0, itens: [] });
  assert.equal(await M.Auditoria.count({ where: { acao: "pagamento.resolvido", alvo: String(id) } }), 1);
  const outra = await M.Auditoria.findOne({ where: { acao: "pagamento.resolvido" } }); assert.equal((await eq.n.post(`${P}/${outra.id}/resolvido`)).status, 404); assert.equal((await a.n.post(`${P}/${id}/resolvido`)).status, 401);
});

test("extrato, busca, meses, análise, informe e planilha", async () => {
  const [loja, a, b] = [await novaEmpresa({ nome: "Empório São João" }), await novoAutonomo(), await novoAutonomo()];
  const outra = await novaEmpresa({ nome: "=Padaria" });
  await feita(loja, a, { funcao: "reposicao", centavos: 1800 }); await feita(outra, a, { emHoras: -50, horas: 5 });
  const cedo = await feita(outra, a, { emHoras: -80 }); await a.n.post("/v1/autonomo/antecipacoes", { missoes: [cedo.id] });
  await irPara(proximoRepasse(hoje())); await fecharRepasses();
  const e = (q = "") => a.n.get(`/v1/autonomo/ganhos/extrato${q}`).then((r) => r.corpo);
  const tudo = await e(); assert.deepEqual([tudo.total, tudo.soma, tudo.missoes, tudo.proximo], [2, 250.4, 3, null]);
  assert.equal((await e("?tipo=antes")).total, 1); assert.equal((await e("?busca=emporio%20REPOSICAO")).total, 1); assert.equal((await e("?busca=emporio%20caixa")).total, 0, "as palavras são da mesma missão");
  assert.equal((await e("?busca=%25")).total, 0); const p1 = await e("?limite=1"); assert.deepEqual([p1.itens.length, p1.proximo], [1, "1"]); assert.equal((await e("?limite=1&cursor=1")).itens.length, 1);
  assert.equal((await e(`?mes=${mesDe(hoje())}`)).meses.length >= 1, true);
  const an = (await a.n.get("/v1/autonomo/ganhos/analise?periodo=tudo")).corpo;
  assert.deepEqual([an.total, an.missoes, an.horas, an.porMissao], [252, 3, 13, 84]);
  assert.deepEqual(an.funcoes.map((f) => [f.id, f.value, f.hours]), [["caixa", 180, 9], ["reposicao", 72, 4]]); assert.deepEqual(an.lojas.map((l) => [l.name, l.n]), [["=Padaria", 2], ["Empório São João", 1]]);
  assert.equal(an.dias.reduce((t, v) => t + v, 0), 252); assert.equal(an.semanas.length, 6); assert.equal(an.semanas.filter((s) => s.empty).length, 4); assert.equal(an.semanas.at(-2).total, 172); assert.equal(an.semanas.at(-1).next, true);
  assert.equal((await a.n.get("/v1/autonomo/ganhos/informe")).corpo.total > 0, true);
  const csv = await a.n.get("/v1/autonomo/ganhos/extrato.csv"); const linhas = csv.corpo.toString().split("\r\n");
  assert.equal(linhas[0], "\ufeffPagamento;Tipo;Data da missão;Função;Loja;Valor;Taxa do Pix"); assert.equal(linhas.length, 4); assert(linhas.some((l) => l.includes("\"'=Padaria\"")));
  assert.equal((await a.n.get(`/v1/autonomo/ganhos/pix/${tudo.itens[0].id}`)).status, 200); assert.equal((await b.n.get(`/v1/autonomo/ganhos/pix/${tudo.itens[0].id}`)).status, 404);
  const vazia = (await b.n.get("/v1/autonomo/ganhos/analise")).corpo; assert.deepEqual([vazia.total, vazia.funcoes, vazia.semanas.length], [0, [], 6]);
});

test("gastos: anotar, mudar, apagar, guardar uma parte e o que é de outra pessoa", async () => {
  const [a, b] = [await novoAutonomo(), await novoAutonomo()];
  await a.conta.update({ preferencias: { reserva: "10" } });
  await M.Repasse.create({ contaId: a.conta.id, dia: hoje(), centavos: 10000, situacao: "pago", idExterno: "x" });
  const novo = { tipo: "Transporte", valor: 8.5, data: hoje(), nota: "ônibus" };
  const g = await a.n.post("/v1/autonomo/gastos", novo); assert.deepEqual([g.status, g.corpo.valor], [201, 8.5]);
  for (const x of [{ valor: 0 }, { valor: 100000 }, { data: somarDias(hoje(), 1) }, { tipo: "Aluguel" }, { nota: "x".repeat(41) }]) assert.equal((await a.n.post("/v1/autonomo/gastos", { ...novo, ...x })).status, 400);
  const v = (await a.n.get("/v1/autonomo/gastos")).corpo; assert.deepEqual([v.recebido, v.gasto, v.guardado, v.sobrou, v.total], [100, 8.5, 9.15, 82.35, 1]);
  assert.equal((await b.n.patch(`/v1/autonomo/gastos/${g.corpo.id}`, { valor: 1 })).status, 404); assert.equal((await b.n.delete(`/v1/autonomo/gastos/${g.corpo.id}`)).status, 404);
  assert.equal((await a.n.patch(`/v1/autonomo/gastos/${g.corpo.id}`, { valor: 10 })).corpo.valor, 10); assert.equal((await a.n.patch(`/v1/autonomo/gastos/${g.corpo.id}`, {})).status, 400);
  assert.equal((await a.n.delete(`/v1/autonomo/gastos/${g.corpo.id}`)).status, 204); assert.equal((await a.n.get("/v1/autonomo/gastos?periodo=anterior")).corpo.total, 0);
});

test("trocar a chave Pix pede a senha, avisa, cifra, esconde e só aceita o próprio CPF", async () => {
  const a = await novoAutonomo(); await a.conta.update({ senhaHash: await guardarSenha(SENHA) });
  const por = (chave, extra) => a.n.put("/v1/autonomo/pix", { chave, senha: SENHA, ...extra });
  assert.equal((await por("ana@exemplo.com", { senha: "errada" })).corpo.error, "senha-incorreta"); assert.equal((await por("111.444.777-35")).corpo.error, "chave-de-outro"); assert.equal((await por("ana@", {})).corpo.error, "dado-invalido");
  assert.equal((await por("ana@exemplo")).corpo.error, "chave-invalida"); assert.equal(enviados.length, 0);
  assert.deepEqual((await por(" Ana@Exemplo.com ")).corpo, { tipo: "email", pix: "an•••@exemplo.com" });
  await a.autonomo.reload(); assert.equal(decifrarTexto(a.autonomo.pixCifrado), "ana@exemplo.com"); assert(!a.autonomo.pixCifrado.toString("latin1").includes("exemplo"));
  assert.equal(enviados.length, 1); assert.equal(await M.Auditoria.count({ where: { acao: "pix.trocar" } }), 1); assert(!JSON.stringify(await M.Auditoria.findAll()).includes("ana@exemplo.com"));
  await por("ana@exemplo.com"); assert.equal(enviados.length, 1, "a mesma chave não avisa de novo");
  assert.deepEqual((await a.n.get("/v1/autonomo/pix")).corpo, { tipo: "email", pix: "an•••@exemplo.com" });
});

test("a chave trocada com um Pix que o banco nunca recebeu: sai uma vez só, para a chave de agora", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()]; const m = await feita(loja, a);
  simulado.pix = "cair-antes"; await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] });
  await a.autonomo.update({ pixTipo: "email", pixCifrado: cifrarTexto("nova@exemplo.com") }); simulado.pix = "pago"; adiantar(5 * 6e4); await conferirPendentes();
  assert.deepEqual(simulado.envios.map((e) => e.chave), ["nova@exemplo.com"]); assert.equal((await ganhosBase(a.conta.id)).next.items.length, 0);
});

test("valor retido: fora do Pix, contestado, descontado e liberado", async () => {
  const [loja, a, b, eq] = [await novaEmpresa(), await novoAutonomo(), await novoAutonomo(), await novaEquipe()];
  const [m, m2] = [await feita(loja, a), await feita(loja, a, { emHoras: -50 })];
  const { itens } = (await eq.n.get(`/v1/equipe/dinheiro/ganhos?conta=${a.conta.id}`)).corpo; const de = (id) => itens.find((i) => i.mission === id).ganho;
  const reter = (id) => eq.n.post(`/v1/equipe/dinheiro/ganhos/${id}/reter`, { motivo: "O check-in foi feito longe da loja." });
  const r = await reter(de(m.id)); assert.equal(r.status, 201); assert.equal((await reter(de(m.id))).status, 409); const r2 = await reter(de(m2.id));
  assert.equal((await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] })).corpo.error, "retida");
  const g = (await a.n.get("/v1/autonomo/ganhos")).corpo; assert.deepEqual([g.ready, g.held, g.holds.length, g.holds[0].key === g.next.items.find((i) => i.key === g.holds[0].key).key], [0, 160, 2, true]);
  await irPara(proximoRepasse(hoje())); await fecharRepasses(); assert.equal(simulado.envios.length, 0);
  const contestar = (n, id, text) => n.post(`/v1/autonomo/retidos/${id}/contestar`, { text });
  assert.equal((await contestar(a.n, r.corpo.id, "curto")).status, 400); assert.equal((await contestar(b.n, r.corpo.id, "Eu estava na loja.")).status, 404);
  assert.equal((await contestar(a.n, r.corpo.id, "Eu estava na loja.")).corpo.stage, "contestado"); assert.equal((await contestar(a.n, r.corpo.id, "Eu estava na loja.")).status, 200, "a fila pode repetir"); assert.equal((await contestar(a.n, r.corpo.id, "Outra coisa agora")).status, 409);
  const descontar = (desconto) => eq.n.post(`/v1/equipe/dinheiro/retidos/${r.corpo.id}/descontar`, { desconto, motivo: "Uma hora sem registro." });
  assert.equal((await descontar(81)).corpo.error, "desconto-alto"); assert.equal((await descontar(20)).corpo.valor, 60); assert.equal((await descontar(20)).status, 422);
  assert.equal((await eq.n.post(`/v1/equipe/dinheiro/retidos/${r2.corpo.id}/liberar`)).corpo.situacao, "liberado");
  const fim = (await a.n.get("/v1/autonomo/ganhos")).corpo; assert.deepEqual([fim.ready, fim.held, fim.holds.map((h) => h.stage), fim.descontados[0].discount], [140, 0, ["liberado"], 20]); assert.deepEqual((await ganhosBase(a.conta.id)).descontados, fim.descontados);
  assert.equal((await eq.n.get("/v1/equipe/dinheiro/retidos")).corpo.total, 0);
});

test("contestar um ganho: só depois de pago, uma por vez, retirar, e o crédito sai em um Pix próprio", async () => {
  const [loja, a, b, eq] = [await novaEmpresa(), await novoAutonomo(), await novoAutonomo(), await novaEquipe()];
  const m = await feita(loja, a); const pedir = (n = a.n) => n.post("/v1/autonomo/contestacoes", { mission: m.id, motivo: "Horas a menos", texto: "Faltou uma hora" });
  assert.equal((await pedir()).corpo.error, "ainda-nao-pago"); await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] });
  assert.equal((await pedir(b.n)).status, 404); const c = await pedir(); assert.deepEqual([c.status, c.corpo.situacao, c.corpo.item.pay], [201, "analise", 80]); assert.equal((await pedir()).status, 409);
  assert.equal((await a.n.get("/v1/autonomo/ganhos/extrato")).corpo.itens[0].contestado, true);
  assert.equal((await b.n.delete(`/v1/autonomo/contestacoes/${c.corpo.id}`)).status, 404); assert.equal((await a.n.delete(`/v1/autonomo/contestacoes/${c.corpo.id}`)).status, 204);
  assert.equal((await a.n.get("/v1/autonomo/contestacoes")).corpo.total, 0); const c2 = (await pedir()).corpo;
  const decidir = () => eq.n.post(`/v1/equipe/dinheiro/contestacoes/${c2.id}/decisao`, { decisao: "aceitar", resposta: "Você tinha razão, faltou uma hora.", credito: 20 });
  assert.deepEqual((await Promise.all([decidir(), decidir()])).map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual(simulado.envios.map((e) => e.centavos), [7840, 2000]);
  const { itens } = (await a.n.get("/v1/autonomo/ganhos/extrato")).corpo; const credito = itens.find((p) => p.total === 20); assert.deepEqual([credito.items[0].mission, credito.items[0].pay], [m.id, 20]);
  const [resp] = (await a.n.get("/v1/autonomo/contestacoes")).corpo.itens; assert.deepEqual([resp.situacao, resp.credito], ["aceita", 20]); assert.equal((await a.n.delete(`/v1/autonomo/contestacoes/${c2.id}`)).status, 422);
});

test("item de crédito vem marcado, para não contar como missão", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; const m = await feita(loja, a);
  await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] });
  const c = await a.n.post("/v1/autonomo/contestacoes", { mission: m.id, motivo: "Horas a menos", texto: "" });
  const r = await eq.n.post(`/v1/equipe/dinheiro/contestacoes/${c.corpo.id}/decisao`, { decisao: "aceitar", credito: 20, resposta: "Faltou uma hora." }); assert.equal(r.status, 200);
  const pix = (await ganhosBase(a.conta.id)).advances.find((p) => p.credito); assert.deepEqual([pix.items.length, pix.items[0].credito, pix.items[0].pay, "hours" in pix.items[0]], [1, true, 20, false]);
  assert.equal((await a.n.get("/v1/autonomo/ganhos")).corpo.advanced, 80, "o crédito não conta como antecipado da semana");
  assert.match((await a.n.get("/v1/autonomo/ganhos/extrato.csv")).corpo.toString(), /Crédito/);
});
test("fechar faturas: uma por empresa ou por unidade, sem repetir, sem missão paga antes nem hora por confirmar", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila Nova"] }), sep = await novaEmpresa({ unidades: ["Um", "Dois"], separar: true }), [a, b] = [await novoAutonomo(), await novoAutonomo()];
  await irPara(`${mesMais(mesDe(hoje()), 1)}-10`);
  const dupla = await feita(loja, a); await M.Participacao.create({ missaoId: dupla.id, contaId: b.conta.id, situacao: "presente" });
  await comMissao(dupla.id, (x, t) => fechar(x, acharPessoa(x, b.conta.id), 120, { acao: "horas" }, t));
  await feita(loja, a, { emHoras: -50, unidade: loja.unidades[1] }); await feita(loja, a, { emHoras: -70, pagaAntes: true });
  const espera = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -90, pessoas: [[a.conta, "finalizada"]] });
  await feita(sep, a, { emHoras: -100 }); await feita(sep, a, { emHoras: -110, unidade: sep.unidades[1] });
  await fecharFaturas(); assert.equal(await M.Fatura.count(), 0, "o mês ainda não acabou");
  await irParaDia1();
  await comMissao(espera.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { acao: "horas" }, t));
  await Promise.all([fecharFaturas(), fecharFaturas()]); await fecharFaturas();
  assert.deepEqual([await M.Fatura.count({ where: { empresaId: loja.empresa.id } }), await M.Fatura.count({ where: { empresaId: sep.empresa.id } })], [1, 2]);
  const { itens: [f], aberto } = (await loja.n.get("/v1/empresa/faturas?itens=sim")).corpo;
  assert.deepEqual([f.month, f.total, f.missions, f.hours, f.status, f.state, f.vencimento, aberto.total], [-1, 200, 2, 10, "Em aberto", "aberta", `${mesDe(hoje())}-28`, 200]);
  assert.deepEqual(f.items.map((i) => [i.people, i.hours, i.pay]), [[1, 4, 80], [2, 6, 120]]); assert.equal(f.items.reduce((t, i) => t + i.pay, 0), f.total);
  const daFatura = enviados.filter((e) => /^Fatura de/.test(e.assunto)); assert.equal(daFatura.length, 2);
  assert.match(daFatura.find((e) => e.para === loja.empresa.emailFatura && !/Dois:/.test(e.texto)).texto, /R\$\s200,00[\s\S]*Vence em: 28 de/); assert.match(daFatura.find((e) => /Dois:/.test(e.texto)).texto, /Dois: R\$\s80,00\s+Um: R\$\s80,00/);
  await irParaDia1(); await fecharFaturas(); const lista = (await loja.n.get("/v1/empresa/faturas")).corpo;
  assert.deepEqual(lista.itens.map((x) => [x.month, x.total, x.resumida]), [[-1, 80, true], [-2, 200, true]], "a hora confirmada depois entrou na seguinte"); assert.equal(lista.itens[1].state, "vencida");
  assert.equal(lista.gastoPorMes.length, 12); assert.deepEqual(lista.gastoPorMes.slice(-3).map((x) => x.valor), [280, 80, 0], "o gráfico soma a fatura e a missão paga com saldo");
});

test("cobrar: mesmo código enquanto vale, banco fora do ar, e só o aviso certo dá baixa", async () => {
  const { loja, fatura } = await comFatura(); const cobrar = (metodo = "pix", h) => loja.n.post(`/v1/empresa/faturas/${fatura.id}/cobranca`, { metodo }, h);
  simulado.cobranca = "cair"; assert.equal((await cobrar()).status, 502); simulado.cobranca = "ok";
  const rs = await Promise.all([cobrar(), cobrar()]); assert.deepEqual(rs.map((r) => r.status), [201, 201]); assert.equal(rs[0].corpo.id, rs[1].corpo.id); const c = rs[0].corpo;
  assert.match(c.codigo, /^DEMONSTRACAO SEM VALOR PIX/); assert.deepEqual([c.valor, c.situacao, c.qr], [80, "aberta", c.codigo]);
  assert.equal((await cobrar("Boleto")).corpo.qr, null); assert.equal((await cobrar("cartao")).status, 400);
  const aviso = { tipo: "cobranca", id: `cob-${c.id}`, situacao: "paga", centavos: 8000, em: agora().toISOString() };
  for (const s of ["", "00", "f".repeat(64)]) assert.equal((await avisoBanco(aviso, s)).status, 401);
  assert.equal((await avisoBanco({ ...aviso, centavos: 7000 })).corpo.resultado, "divergente"); assert.equal((await avisoBanco({ ...aviso, centavos: undefined })).corpo.resultado, "divergente"); await fatura.reload(); assert.equal(fatura.situacao, "aberta");
  assert.deepEqual((await Promise.all([avisoBanco(aviso), avisoBanco(aviso)])).map((r) => r.corpo.resultado).sort(), ["paga", "repetido"]);
  assert.equal((await avisoBanco({ ...aviso, situacao: "vencida" })).corpo.resultado, "repetido"); assert.equal((await avisoBanco({ ...aviso, id: "cob-outra" })).corpo.resultado, "ignorado");
  const f = (await loja.n.get(`/v1/empresa/faturas/${fatura.id}`)).corpo; assert.deepEqual([f.status, f.method, f.paidOn, f.cobranca], ["Paga", "Pix", hoje(), null]);
  assert.equal((await loja.n.get(`/v1/empresa/cobrancas/${c.id}`)).corpo.situacao, "paga"); assert.equal((await cobrar()).corpo.error, "ja-paga");
  const boleto = await M.Cobranca.findOne({ where: { metodo: "boleto" } }); assert.equal(boleto.situacao, "cancelada");
  await avisoBanco({ ...aviso, id: boleto.idExterno }); assert.equal(await M.Auditoria.count({ where: { acao: "pagamento.problema.fatura-em-dobro" } }), 1);
  assert.equal((await loja.n.get(`/v1/empresa/faturas/${fatura.id}/recibo`)).corpo.fatura.method, "Pix");
});

test("vencimento: avisa uma vez por fase, bloqueia no prazo e libera ao pagar a última vencida", async () => {
  const { loja, a, fatura } = await comFatura(); const situacao = async () => (await loja.empresa.reload()).situacao;
  const fases = async () => { await avisarVencimentos(); await avisarVencimentos(); return M.Evento.count({ where: { tipo: "fatura", titulo: ["Fatura perto de vencer", "Fatura vence hoje", "Fatura vencida"] } }); };
  assert.equal(await fases(), 0); await irPara(somarDias(fatura.vencimento, -3)); assert.equal(await fases(), 1); await irPara(fatura.vencimento); assert.equal(await fases(), 2);
  await bloquearAtrasadas(); assert.equal(await situacao(), "ativa");
  await irPara(somarDias(fatura.vencimento, 5)); await bloquearAtrasadas(); assert.equal(await situacao(), "ativa", "no quinto dia ainda não");
  await feita(loja, a, { emHoras: -100 });
  await irPara(somarDias(fatura.vencimento, 6)); assert.equal(await fases(), 3); await Promise.all([bloquearAtrasadas(), bloquearAtrasadas()]); assert.equal(await situacao(), "bloqueada");
  assert.equal(await M.Evento.count({ where: { titulo: "Publicar está bloqueado" } }), 1);
  const c = await loja.n.post(`/v1/empresa/faturas/${fatura.id}/cobranca`, { metodo: "boleto" }); assert.equal(c.status, 201, "bloqueada ainda paga");
  const eq = await novaEquipe(); assert.equal((await loja.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, {})).status, 401);
  assert.equal((await eq.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, { centavos: 1 })).corpo.resultado, "divergente"); assert.equal(await situacao(), "bloqueada");
  assert.equal((await eq.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, {})).corpo.resultado, "paga"); assert.equal(await situacao(), "ativa");
});

test("duas vencidas: só a última libera; a equipe pode liberar com prazo", async () => {
  const { loja, a, fatura } = await comFatura(); await irPara(somarDias(hoje(), 9)); await feita(loja, a); await irParaDia1(); await fecharFaturas(); await loja.n.get("/v1/empresa/saldo"); // a sessão vence em 90 dias sem uso
  await irPara(somarDias(mesDe(hoje()) + "-28", 7)); await bloquearAtrasadas(); const outra = await M.Fatura.findOne({ where: { competencia: mesMais(fatura.competencia, 1) } }); const eq = await novaEquipe();
  const pagar = async (id) => { const c = await loja.n.post(`/v1/empresa/faturas/${id}/cobranca`, { metodo: "pix" }); assert.equal(c.status, 201); await eq.n.post(`/v1/pagamentos/simular/cobrancas/${c.corpo.id}`, {}); return (await loja.empresa.reload()).situacao; };
  assert.equal((await eq.n.get("/v1/equipe/dinheiro/faturas")).corpo.total, 2); assert.equal(await pagar(outra.id), "bloqueada");
  assert.equal((await eq.n.post(`/v1/equipe/dinheiro/empresas/${loja.empresa.id}/bloqueio`, { bloquear: false, motivo: "Combinou pagar até sexta" })).corpo.situacao, "ativa"); await bloquearAtrasadas(); assert.equal((await loja.empresa.reload()).situacao, "ativa");
  adiantar(8 * 864e5); await bloquearAtrasadas(); assert.equal((await loja.empresa.reload()).situacao, "bloqueada"); assert.equal(await pagar(fatura.id), "ativa");
});

test("contestar fatura: crédito na aberta cancela o código velho; na paga vai para a próxima, uma vez", async () => {
  await trocarRegras({ FATURA_LIGADA: true }); const { loja, a, fatura } = await comFatura({ missoes: 2 }); const eq = await novaEquipe(); const f = (await loja.n.get(`/v1/empresa/faturas/${fatura.id}`)).corpo; const [i1, i2] = f.items;
  const contestar = (item, extra) => loja.n.post("/v1/empresa/contestacoes", { bill: f.id, item, motivo: "Horas a mais", ...extra });
  assert.equal((await contestar(i1.id, { motivo: "Nada" })).status, 400); assert.equal((await contestar(f.id)).status, 404);
  const c = await contestar(i1.id); assert.deepEqual([c.status, c.corpo.item.id, c.corpo.item.pay], [201, i1.id, 80]); assert.equal((await contestar(i1.id)).status, 409);
  const velho = (await loja.n.post(`/v1/empresa/faturas/${f.id}/cobranca`, { metodo: "pix" })).corpo;
  const aceitar = (id, credito) => eq.n.post(`/v1/equipe/dinheiro/contestacoes/${id}/decisao`, { decisao: "aceitar", resposta: "Confere, houve hora a mais.", credito });
  assert.equal((await aceitar(c.corpo.id, 81)).corpo.error, "credito-alto"); assert.equal((await aceitar(c.corpo.id, 30)).status, 200);
  const com = (await loja.n.get(`/v1/empresa/faturas/${f.id}`)).corpo; assert.deepEqual([com.total, com.missions, com.items.length, com.items.reduce((t, i) => t + i.pay, 0)], [130, 2, 3, 130]);
  assert.equal((await loja.n.get(`/v1/empresa/cobrancas/${velho.id}`)).corpo.situacao, "cancelada"); const novo = (await loja.n.post(`/v1/empresa/faturas/${f.id}/cobranca`, { metodo: "pix" })).corpo; assert.equal(novo.valor, 130);
  await eq.n.post(`/v1/pagamentos/simular/cobrancas/${novo.id}`, {});
  const c2 = (await contestar(i2.id)).corpo; assert.equal((await aceitar(c2.id, 50)).status, 200); await fatura.reload(); assert.equal(fatura.totalCentavos, 13000, "a paga não muda");
  await irPara(somarDias(hoje(), 9)); await feita(loja, a); await irParaDia1(); await fecharFaturas(); await fecharFaturas();
  const prox = (await loja.n.get("/v1/empresa/faturas?itens=sim")).corpo.itens[0]; assert.equal(prox.total, 30); assert(prox.items.some((i) => i.pay === -50 && i.text === "Crédito de contestação"));
  await irPara(somarDias(hoje(), 9)); await feita(loja, a); await irParaDia1(); await fecharFaturas(); assert.equal((await loja.n.get("/v1/empresa/faturas")).corpo.itens[0].total, 80);
  assert.equal((await loja.n.get("/v1/empresa/contestacoes")).corpo.total, 2); assert.equal((await loja.n.delete(`/v1/empresa/contestacoes/${c2.id}`)).status, 422);
});

test("saldo: recarga só entra com o aviso, uma vez, e o extrato bate com a soma", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila Nova"], modo: "saldo" }), [u, u2] = loja.unidades, eq = await novaEquipe(), a = await novoAutonomo();
  const recarregar = (corpo, h) => loja.n.post("/v1/empresa/saldo/recargas", { unit: u.id, value: 200, method: "Pix", ...corpo }, h);
  assert.match((await recarregar({ value: 49 })).corpo.message, /mínimo é R\$ 50/); assert.match((await recarregar({ value: 1000001 })).corpo.message, /1\.000\.000/); assert.equal((await recarregar({ value: 60.5 })).status, 400);
  const alheia = await novaEmpresa(); assert.equal((await recarregar({ unit: alheia.unidades[0].id })).status, 404);
  const [r, r2] = [await recarregar({}, { "idempotency-key": "r" }), await recarregar({}, { "idempotency-key": "r" })]; assert.equal(r.corpo.id, r2.corpo.id); assert.equal(await saldoDe(u.id), 0);
  await eq.n.post(`/v1/pagamentos/simular/cobrancas/${r.corpo.id}`, {}); await eq.n.post(`/v1/pagamentos/simular/cobrancas/${r.corpo.id}`, {}); assert.equal(await saldoDe(u.id), 20000);
  await feita(loja, a, { pagaAntes: true, minutos: 180 });
  const s = (await loja.n.get("/v1/empresa/saldo")).corpo; assert.deepEqual([s.wallet, s.soma, s.total], [{ [u.id]: 220, [u2.id]: 0 }, 220, 2]);
  assert.deepEqual(s.itens.map((v) => [v.kind, v.value, v.text]).sort(), [["estorno", 20, "Horas não trabalhadas"], ["recarga", 200, "Pix"]]); assert.equal(s.itens.find((v) => v.kind === "recarga").by, loja.gestor.nome); assert(s.units[0].last);
  assert.equal((await loja.n.get("/v1/empresa/saldo?tipo=recarga")).corpo.total, 1);
  const e = (await loja.n.get("/v1/empresa/estornos")).corpo; assert.deepEqual([e.origem, e.soma, e.motivos[0].n, e.temOutra], ["saldo", 20, 1, false]);
  const csv = (await loja.n.get("/v1/empresa/saldo.csv")).corpo.toString(); assert.match(csv, /^\ufeffData;Unidade;Movimento;Quem fez;Pessoas;Taxa do Ponto União;Valor\r\n/); assert.match(csv, /"Recarga por Pix"/); assert.match(csv, /"Estorno: horas não trabalhadas"/);
  assert.equal((await loja.n.get("/v1/empresa/estornos.csv")).status, 200);
});

test("o que não foi cobrado, com o motivo", async () => {
  const loja = await novaEmpresa(), [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], base = { empresa: loja.empresa, unidade: loja.unidades[0] };
  await feita(loja, a, { minutos: 180 }); // vaga vazia (80) e uma hora a menos (20)
  await novaMissao({ ...base, emHoras: -60, vagas: 2, pessoas: [[b.conta, "falta"], [c.conta, "barrada"]] }); await novaMissao({ ...base, emHoras: 30, vagas: 3, canceladaEm: agora() }); await novaMissao({ ...base, emHoras: 40 });
  await novaMissao({ ...base, emHoras: -90, vagas: 1, pessoas: [[a.conta, "finalizada", { entradaEm: null }]] }); await novaMissao({ ...base, emHoras: -120, pagaAntes: true });
  assert.equal((await loja.n.get("/v1/empresa/estornos")).corpo.origem, "saldo", "sem fatura, a tela abre no saldo"); await trocarRegras({ FATURA_LIGADA: true });
  const e = (await loja.n.get("/v1/empresa/estornos")).corpo; assert.equal(e.origem, "fatura");
  assert.deepEqual(Object.fromEntries(e.motivos.map((m) => [m.id, m.value])), { "Missão cancelada": 240, "Lugares não ocupados": 80, Falta: 80, "Não entrou na loja": 80, "Horas não trabalhadas": 20 });
  assert.deepEqual([e.soma, e.total], [500, 5]); assert.equal(e.itens[0].detail, "Operador de caixa, 3 lugares"); assert.equal(e.itens.find((i) => i.reason === "Falta").detail, `Operador de caixa, ${b.autonomo.nome}`);
  const so = (await loja.n.get("/v1/empresa/estornos?motivo=Falta")).corpo; assert.deepEqual([so.total, so.soma], [1, 500]);
  assert.equal((await loja.n.get("/v1/empresa/gastos.csv")).corpo.toString().split("\r\n").length, 3);
});

test("permissão: papel, unidade, outra empresa, outro tipo de conta e sem entrar", async () => {
  const { loja, fatura } = await comFatura({ unidades: ["Centro", "Vila Nova"] }), [u, u2] = loja.unidades, outra = await novaEmpresa(), a = await novoAutonomo(), eq = await novaEquipe();
  const [gerente, fin, finU] = [await novoGestor(loja.empresa, "gerente"), await novoGestor(loja.empresa, "financeiro"), await novoGestor(loja.empresa, "financeiro", u.id)];
  const leituras = ["faturas", `faturas/${fatura.id}`, `faturas/${fatura.id}/papel`, "faturas.csv", "gastos.csv", "contestacoes", "saldo", "saldo.csv", "estornos", "estornos.csv"];
  for (const r of leituras) {
    assert.equal((await gerente.n.get(`/v1/empresa/${r}`)).status, 403, r); assert.equal((await fin.n.get(`/v1/empresa/${r}`)).status, 200, r); assert.equal((await a.n.get(`/v1/empresa/${r}`)).status, 401, r); assert.equal((await navegador().get(`/v1/empresa/${r}`)).status, 401, r);
  }
  assert.equal((await gerente.n.post("/v1/empresa/saldo/recargas", { unit: u.id, value: 100, method: "pix" })).status, 403); assert.equal((await finU.n.post("/v1/empresa/saldo/recargas", { unit: u2.id, value: 100, method: "pix" })).status, 404);
  assert.equal((await outra.n.get(`/v1/empresa/faturas/${fatura.id}`)).status, 404); assert.equal((await outra.n.post(`/v1/empresa/faturas/${fatura.id}/cobranca`, { metodo: "pix" })).status, 404); assert.equal((await finU.n.get(`/v1/empresa/faturas/${fatura.id}`)).status, 404, "a fatura da empresa toda não é da unidade");
  for (const r of ["saldo", "estornos", "gastos.csv"]) assert.equal((await finU.n.get(`/v1/empresa/${r}?unidade=${u2.id}`)).status, 404, r); assert.deepEqual(Object.keys((await finU.n.get("/v1/empresa/saldo")).corpo.wallet), [u.id]);
  const c = (await loja.n.post(`/v1/empresa/faturas/${fatura.id}/cobranca`, { metodo: "pix" })).corpo; for (const x of [outra, finU]) assert.equal((await x.n.get(`/v1/empresa/cobrancas/${c.id}`)).status, 404);
  for (const r of ["ganhos", "ganhos/extrato", "gastos", "contestacoes", "pix"]) assert.equal((await loja.n.get(`/v1/autonomo/${r}`)).status, 401, r);
  for (const r of ["repasses", "faturas", "retidos", "contestacoes", "problemas"]) { assert.equal((await eq.n.get(`/v1/equipe/dinheiro/${r}`)).status, 200, r); assert.equal((await loja.n.get(`/v1/equipe/dinheiro/${r}`)).status, 401, r); }
  const ger = { ...gerente.gestor.get(), empresa: loja.empresa }; assert.deepEqual(await dinheiroBase(ger), { wallet: { [u.id]: 0, [u2.id]: 0 }, moves: [], recargas: [], invoices: [], gastoMes: null, gastoPorMes: [] });
});

test("volume: centenas de missões respondem com o mesmo número de consultas", async () => {
  const loja = await novaEmpresa(), pessoas = []; for (let i = 0; i < 20; i++) pessoas.push(await novoAutonomo());
  const [a] = pessoas; const dia1 = `${mesMais(mesDe(hoje()), 1)}-20`; await irPara(dia1);
  const modelo = (await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, vagas: 3 })).get(); const ms = Array.from({ length: 600 }, (_, i) => ({ ...modelo, id: undefined, inicioEm: new Date(modelo.inicioEm - i * 6e4), fimEm: new Date(modelo.fimEm - i * 6e4) }));
  const missoes = await M.Missao.bulkCreate(ms); const ps = await M.Participacao.bulkCreate(missoes.flatMap((m, i) => [a, pessoas[1 + (i % 19)]].map((x) => ({ missaoId: m.id, contaId: x.conta.id, situacao: "finalizada", horasOkEm: agora(), valorCentavos: 8000 }))));
  await M.Ganho.bulkCreate(ps.map((p) => ({ contaId: p.contaId, participacaoId: p.id, missaoId: p.missaoId, centavos: 8000 })));
  await irPara(proximoRepasse(hoje())); const r = await fecharRepasses(); assert.deepEqual([r.criados, r.pagos, r.falhas], [20, 20, 0]); await irParaDia1(); assert.equal((await fecharFaturas()).faturas, 1);
  for (const [quem, rota] of [[a, "autonomo/ganhos"], [a, "autonomo/ganhos/extrato"], [a, "autonomo/ganhos/analise?periodo=tudo"], [loja, "empresa/faturas?itens=sim"], [loja, "empresa/estornos?limite=200"], [loja, "empresa/gastos.csv"], [loja, "empresa/saldo"]]) {
    const [res, n] = await contarConsultas(() => quem.n.get(`/v1/${rota}`)); assert.equal(res.status, 200); assert(n <= 20, `${rota}: ${n} consultas`); // o tempo se mede na carga
  }
  const f = (await loja.n.get("/v1/empresa/faturas?itens=sim")).corpo.itens[0]; assert.deepEqual([f.missions, f.total, f.hours], [600, 96000, 4800]);
});
