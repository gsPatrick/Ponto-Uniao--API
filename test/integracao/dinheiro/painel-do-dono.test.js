/** O dono opera à mão: recargas, repasses, antecipações, o ganho dele e de quem é o dinheiro na conta. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fecharRepasses } from "../../../src/features/ganhos/repasse-semanal.service.js";
import { conferirPendentes } from "../../../src/features/pagamentos/conferir.service.js";
import { existeSimulacao } from "../../../src/features/pagamentos/simular.service.js";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { devolverSobras } from "../../../src/features/tarefas/fim-da-missao.service.js";
import { criarCobranca, consultarCobranca, consultarPix, enviarPix, lerAviso, modoDe, simulado, zerarSimulado } from "../../../src/providers/pagamentos/index.js";
import { cifrarTexto } from "../../../src/utils/cripto.js";
import { custoDe } from "../../../src/utils/taxa.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { contarConsultas, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, somarDias, subir, trocarRegras } from "../../apoio/index.js";

const DIA = 864e5, URL = "/v1/equipe/dinheiro";
before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const hoje = () => diaEm(agora());
/** Saldo, missão paga antes com taxa e uma pessoa por participação. */
async function loja(centavos = 1_000_000) {
  const l = await novaEmpresa({ unidades: ["Centro"], modo: "saldo" });
  await M.sequelize.transaction((t) => lancar({ unidadeId: l.unidades[0].id, tipo: "recarga", centavos, texto: "Pix", chave: `r:${l.empresa.id}` }, t));
  return l;
}
async function publicar(l, extra = {}) {
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], pagaAntes: true, taxaPct: 10, ...extra });
  await M.sequelize.transaction((t) => lancar({ unidadeId: m.unidadeId, tipo: "missao", centavos: -m.vagas * custoDe(m, m.duracaoMin), texto: "publicada", missaoId: m.id, chave: `p:${m.id}` }, t));
  return m;
}
const confirmar = (m, conta, minutos = 240) => comMissao(m.id, (missao, t) => fechar(missao, acharPessoa(missao, conta.id), minutos, { acao: "horas.ok" }, t));
async function trabalhou(l, quem, extra) { const m = await publicar(l, { emHoras: -30, vagas: 1, pessoas: [[quem.conta, "finalizada"]], ...extra }); await confirmar(m, quem.conta); return m; }
/** Chega o dia do repasse: a data prevista dos ganhos passa a ser hoje. */
async function fecharSemana() { await M.sequelize.query("UPDATE ganhos SET repasse_previsto = :hoje WHERE repasse_id IS NULL", { replacements: { hoje: hoje() } }); return fecharRepasses(); }

test("modo manual: vale em produção, nunca move dinheiro e nunca manda reenviar", async () => {
  assert.equal(modoDe({ producao: true, PAGAMENTOS_MODO: "manual" }), "manual"); assert.throws(() => modoDe({ producao: true, PAGAMENTOS_MODO: "simulado" }), /manual ou um fornecedor/);
  assert.equal((await criarCobranca({ id: "x", metodo: "pix", centavos: 100, descricao: "S" })).codigo, "");
  await assert.rejects(criarCobranca({ id: "x", metodo: "boleto", centavos: 100, descricao: "S" }), (e) => e.code === "so-pix");
  assert.deepEqual([(await consultarCobranca("x")).situacao, (await enviarPix({ id: "x", centavos: 1 })).situacao, (await consultarPix("nunca-visto")).situacao], ["aberta", "enviando", "enviando"]);
  assert.throws(() => lerAviso({ bruto: "{}", assinatura: "" }), (e) => e.statusCode === 404); assert.equal(simulado.envios.length, 0);
  assert.equal(existeSimulacao({ producao: false, PAGAMENTOS_MODO: "manual" }), false);
});
test("Pix da semana espera a equipe: dias depois, nada é reenviado nem dado como falha", async () => {
  const l = await loja(), [a, b] = [await novoAutonomo(), await novoAutonomo()], { n } = await novaEquipe();
  await trabalhou(l, a); await trabalhou(l, b, { centavos: 2500 });
  const placar = await fecharSemana(); assert.deepEqual([placar.criados, placar.pagos, placar.falhas], [2, 0, 0]);
  adiantar(6 * DIA); assert.deepEqual(await conferirPendentes(), { pix: 0, cobrancas: 0, falhas: 0 });
  assert.equal(await M.Repasse.count({ where: { situacao: "enviando" } }), 2); assert.equal(simulado.envios.length, 0);
  const r = (await n.get(`${URL}/repasses?situacao=enviando&tipo=semanal`)).corpo;
  assert.deepEqual([r.total, r.soma, r.itens.map((i) => i.total).sort((x, y) => x - y), r.itens[0].missoes], [2, 180, [80, 100], 1]);
  assert.ok(r.itens.every((i) => i.chave.includes("•") && !JSON.stringify(i).includes("52998224725")), "a lista não mostra a chave inteira");
  const s = (await n.get(`${URL}/repasses/semana`)).corpo; assert.deepEqual([s.pagar, s.semChave], [{ quantos: 2, total: 180 }, []]);
  const f = (await n.get("/v1/equipe/filas")).corpo.filas; assert.deepEqual([f.pixDaSemana.quantos, f.antecipacoes.quantos], [2, 0]);
});
test("chave inteira só ao pagar, com registro; já pago, não mostra mais", async () => {
  const l = await loja(), a = await novoAutonomo(), { n, conta } = await novaEquipe(); await trabalhou(l, a); await fecharSemana();
  const p = await M.Repasse.findOne(), url = `${URL}/repasses/${p.id}`;
  const c = await n.post(`${url}/chave`); assert.deepEqual([c.status, c.corpo.chave, c.corpo.tipo, c.corpo.total, c.corpo.trocou], [200, "52998224725", "cpf", 80, false]); assert.equal(c.cabecalhos.get("cache-control"), "no-store");
  const log = await M.Auditoria.findOne({ where: { acao: "pix.ver-chave" } }); assert.deepEqual([log.contaId, log.alvo], [conta.id, p.id]); assert.ok(!JSON.stringify(log.detalhe).includes("52998224725"));
  await a.autonomo.update({ pixTipo: "email", pixCifrado: cifrarTexto("ana@exemplo.com") }); const d = (await n.post(`${url}/chave`)).corpo; assert.deepEqual([d.chave, d.trocou], ["ana@exemplo.com", true]);
  assert.equal((await n.post(`${url}/feito`)).corpo.situacao, "pago"); assert.equal((await n.post(`${url}/chave`)).status, 409);
  for (const outro of [a, l]) assert.equal((await outro.n.post(`${url}/chave`)).status, 401);
});
test("feito: repetir, tocar duas vezes junto e em lote paga e avisa uma vez só", async () => {
  const l = await loja(), gente = await Promise.all(Array.from({ length: 5 }, () => novoAutonomo())), { n } = await novaEquipe();
  for (const g of gente) await trabalhou(l, g); await fecharSemana();
  const ids = (await M.Repasse.findAll()).map((r) => r.id), h = { "idempotency-key": "k1" };
  const [x, y] = await Promise.all([n.post(`${URL}/repasses/${ids[0]}/feito`), n.post(`${URL}/repasses/${ids[0]}/feito`)]); assert.deepEqual([x.status, y.status, [x.corpo.repetido, y.corpo.repetido].sort()], [200, 200, [false, true]]);
  await n.post(`${URL}/repasses/${ids[1]}/devolvido`, { motivo: "Chave não encontrada pelo banco." });
  const lote = await n.post(`${URL}/repasses/feitos`, { ids }, h); assert.deepEqual([lote.corpo.feitos.length, lote.corpo.falhas.map((f) => f.error)], [4, ["pix-devolvido"]]);
  assert.deepEqual((await n.post(`${URL}/repasses/feitos`, { ids }, h)).corpo, lote.corpo); assert.equal(await M.Auditoria.count({ where: { acao: "pix.feito" } }), 4);
  assert.equal((await n.post(`${URL}/repasses/feitos`, { ids: [] })).status, 400); assert.equal((await n.post(`${URL}/repasses/${l.empresa.id}/feito`)).status, 404);
});
test("devolvido: exige motivo, o valor volta para a pessoa e dá para reenviar", async () => {
  const l = await loja(), a = await novoAutonomo(), { n } = await novaEquipe(); await trabalhou(l, a); await fecharSemana();
  const p = await M.Repasse.findOne(), url = `${URL}/repasses/${p.id}`; assert.equal((await n.post(`${url}/devolvido`, { motivo: "" })).status, 400);
  await n.post(`${url}/feito`); assert.equal((await n.post(`${url}/devolvido`, { motivo: "Conta encerrada." })).corpo.situacao, "falhou");
  assert.equal((await n.get(`${URL}/caixa`)).corpo.pessoas.confirmado, 80); assert.equal((await n.get(`${URL}/repasses`)).corpo.itens[0].motivo, "Conta encerrada.");
  assert.equal((await n.post(`${url}/reenviar`)).corpo.situacao, "enviando"); const c = (await n.get(`${URL}/caixa`)).corpo.pessoas; assert.deepEqual([c.confirmado, c.naFila], [0, 80]);
  assert.equal((await n.post(`${url}/feito`)).corpo.situacao, "pago");
});
test("antecipação: prazo no próximo dia útil, atraso e taxa no ganho só depois de paga", async () => {
  const l = await loja(), a = await novoAutonomo(), { n } = await novaEquipe(), m = await trabalhou(l, a, { centavos: 5000 });
  const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] }); assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const [p] = (await n.get(`${URL}/repasses?situacao=enviando&tipo=antecipado`)).corpo.itens; assert.deepEqual([p.total, p.fee, p.atrasado], [196, 4, false]); assert.match(p.ate, /T01:00:00/); assert.ok(new Date(p.ate) > agora());
  assert.equal((await n.get(`${URL}/ganho`)).corpo.antecipacoes.taxa, 0); adiantar(8 * DIA); assert.equal((await n.get(`${URL}/repasses/${p.id}`)).corpo.atrasado, true);
  await n.post(`${URL}/repasses/${p.id}/feito`); const g = (await n.get(`${URL}/ganho?de=${somarDias(hoje(), -30)}`)).corpo; assert.deepEqual([g.antecipacoes, g.missoes.taxa, g.total], [{ taxa: 4, quantas: 1 }, 20, 24]);
});
test("ganho: só horas confirmadas, com a taxa gravada em cada missão; previsto separado e por empresa", async () => {
  const [l1, l2] = [await loja(), await loja()], [a, b, c] = await Promise.all([novoAutonomo(), novoAutonomo(), novoAutonomo()]), { n } = await novaEquipe();
  await trabalhou(l1, a); await trabalhou(l2, b, { taxaPct: 5 }); await trabalhou(l2, c, { taxaPct: 0 });
  // Arredonda por pessoa: 3 × 33,33 a 10% dá 3 × 3,33, e não 10,00.
  const m = await publicar(l1, { emHoras: -40, horas: 1, vagas: 3, centavos: 3333, pessoas: [[a.conta, "finalizada"], [b.conta, "finalizada"], [c.conta, "finalizada"]] }); for (const p of [a, b, c]) await confirmar(m, p.conta, 60);
  await publicar(l1, { vagas: 2 }); await publicar(l1, { emHoras: -5, vagas: 1, pessoas: [[a.conta, "finalizada"]] });
  const g = (await n.get(`${URL}/ganho?de=${somarDias(hoje(), -5)}`)).corpo;
  assert.deepEqual([g.missoes.taxa, g.previsto, g.total], [21.99, { taxa: 24, missoes: 2 }, 21.99]); assert.deepEqual(g.empresas.itens.map((e) => e.taxa), [17.99, 4]); assert.equal(g.porMes.reduce((t, x) => t + x.missoes, 0), 21.99);
  assert.equal((await n.get(`${URL}/ganho?de=2026-02-02&ate=2026-02-01`)).status, 400); assert.equal((await n.get(`${URL}/ganho?de=2020-01-01&ate=2020-02-01`)).corpo.total, 0);
});
test("caixa: cada centavo que entrou é saldo, reservado, das pessoas ou do Ponto União", async () => {
  const l = await loja(500_000), gente = await Promise.all(Array.from({ length: 6 }, () => novoAutonomo())), { n } = await novaEquipe(), [a, b, c, d, e, f] = gente;
  const conferir = async (nome) => {
    const [k, g] = [(await n.get(`${URL}/caixa`)).corpo, (await n.get(`${URL}/ganho?de=${somarDias(hoje(), -60)}`)).corpo];
    const pago = Number(await M.Repasse.sum("centavos", { where: { situacao: "pago" } }) || 0) / 100;
    assert.equal(Math.round((k.empresas.saldo + k.empresas.reservado + k.pessoas.total + pago + g.missoes.taxa) * 100), 500_000, nome); assert.equal(k.naoESeu, Math.round((k.empresas.saldo + k.empresas.reservado + k.pessoas.total) * 100) / 100);
    return k;
  };
  await conferir("vazio"); const futura = await publicar(l, { vagas: 4, centavos: 2333, pessoas: [[a.conta, "reservada"], [b.conta, "confirmada"]] }); await conferir("publicada");
  const m = await publicar(l, { emHoras: -30, vagas: 6, centavos: 1999, pessoas: [[a.conta, "finalizada"], [b.conta, "finalizada"], [c.conta, "finalizada"], [d.conta, "analise"], [e.conta, "confirmada"]] }); await conferir("feita, por conferir");
  await confirmar(m, a.conta); await conferir("uma confirmada"); await confirmar(m, b.conta, 175); await conferir("saiu antes"); await devolverSobras(); await conferir("lugar vazio devolvido");
  assert.equal((await l.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${e.conta.id}/falta`)).status < 300, true); await conferir("falta");
  await trabalhou(l, f); await fecharSemana(); await conferir("semana fechada"); const p = await M.Repasse.findOne(); await n.post(`${URL}/repasses/${p.id}/feito`); await conferir("um pago");
  const q = await M.Repasse.findOne({ where: { situacao: "enviando" } }); await n.post(`${URL}/repasses/${q.id}/devolvido`, { motivo: "Banco recusou." }); await conferir("um devolvido");
  assert.ok((await l.n.delete(`/v1/empresa/missoes/${futura.id}`)).status < 500); await conferir("cancelada");
});
test("quem está sem chave aparece à parte; planilha esconde a chave e fica registrada", async () => {
  const l = await loja(), [a, b] = [await novoAutonomo({ nome: "=José Ávila" }), await novoAutonomo({ pixCifrado: null })], { n } = await novaEquipe(); await trabalhou(l, a); await trabalhou(l, b); await fecharSemana();
  const s = (await n.get(`${URL}/repasses/semana`)).corpo; assert.deepEqual([s.pagar.quantos, s.semChave.map((x) => [x.conta, x.total])], [1, [[b.conta.id, 80]]]);
  assert.equal((await n.get(`${URL}/repasses?situacao=enviando&busca=jose avila`)).corpo.total, 1); assert.equal((await n.get(`${URL}/repasses?situacao=enviando&busca=%25`)).corpo.total, 0);
  const csv = (await n.get(`${URL}/repasses.csv?situacao=enviando`)).corpo.toString(); assert.match(csv, /"'=José Ávila"/); assert.match(csv, /"80,00"/); assert.ok(!csv.includes("52998224725")); assert.equal(await M.Auditoria.count({ where: { acao: "pix.planilha" } }), 1);
});
test("volume: 400 Pix na fila respondem com poucas consultas", async () => {
  const contas = await M.Conta.bulkCreate(Array.from({ length: 400 }, (_, i) => ({ tipo: "autonomo", email: `v${i}@exemplo.com`, senhaHash: "x", emailConfirmadoEm: agora() })));
  await M.Autonomo.bulkCreate(contas.map((c, i) => ({ contaId: c.id, nome: `Pessoa de Nome Comprido Número ${i}`, apelido: "", pixTipo: "cpf", pixCifrado: cifrarTexto("52998224725") })));
  await M.Repasse.bulkCreate(contas.map((c, i) => ({ contaId: c.id, dia: hoje(), tipo: "semanal", centavos: 1000 + i, taxaCentavos: 0, situacao: "enviando", motivo: "", idExterno: `pix-${c.id}-1`, chaveMascarada: "•••" })));
  const { n } = await novaEquipe();
  const [{ corpo: r }, consultas] = await contarConsultas(() => n.get(`${URL}/repasses?situacao=enviando&limite=100`));
  assert.deepEqual([r.itens.length, r.total, r.proximo, r.soma], [100, 400, "100", (400 * 1000 + (399 * 400) / 2) / 100]); assert.ok(consultas <= 6, `${consultas} consultas`);
});
test("recargas: só confirma quem é da equipe, uma vez, com o valor que chegou; recusar pede motivo", async () => {
  const l = await novaEmpresa({ modo: "saldo" }), { n } = await novaEquipe(), [u] = l.unidades, url = `${URL}/recargas`;
  const pedir = (centavos, extra) => M.Cobranca.create({ empresaId: l.empresa.id, unidadeId: u.id, metodo: "pix", centavos, codigo: "", situacao: "aberta", idExterno: `cob-${centavos}`, venceEm: new Date(agora().getTime() + DIA), pedidaPorNome: "Rui", informadaEm: agora(), informadaPor: "Rui", ...extra });
  const [a, b, c] = [await pedir(50_000), await pedir(20_000), await pedir(30_000)], saldo = async () => (await n.get(`${URL}/caixa`)).corpo.empresas.saldo;
  assert.equal((await n.get("/v1/equipe/filas")).corpo.filas.recargas.quantos, 3); assert.equal((await n.get(`${url}?fase=conferencia`)).corpo.total, 3); assert.equal((await n.get(`${url}?fase=nada`)).status, 400);
  const dois = await Promise.all([n.post(`${url}/${a.id}/confirmar`, {}), n.post(`${url}/${a.id}/confirmar`, {})]); assert.deepEqual(dois.map((r) => r.status), [200, 200], JSON.stringify(dois[0].corpo)); assert.equal(await saldo(), 500);
  const d = await n.post(`${url}/${b.id}/confirmar`, { recebido: 180.5, nota: "Faltou uma parte." }); assert.deepEqual([d.corpo.fase, d.corpo.valor, d.corpo.recebido, await saldo()], ["diferente", 200, 180.5, 680.5]);
  assert.equal((await n.post(`${url}/${b.id}/confirmar`, {})).corpo.error, "ja-conferida"); for (const recebido of [0, -5, 10.555, "100"]) assert.equal((await n.post(`${url}/${c.id}/confirmar`, { recebido })).status, 400);
  assert.equal((await n.post(`${url}/${c.id}/recusar`, {})).status, 400); assert.equal((await n.post(`${url}/${c.id}/recusar`, { motivo: "O Pix não apareceu na conta." })).corpo.fase, "recusada"); assert.equal(await saldo(), 680.5);
  assert.equal((await n.post(`${url}/${a.id}/recusar`, { motivo: "O Pix não apareceu na conta." })).status, 409); assert.equal((await n.get(`${url}/${a.id}/comprovante`)).status, 404); assert.equal((await n.get("/v1/equipe/filas")).corpo.filas.recargas.quantos, 0);
  assert.deepEqual([await M.Auditoria.count({ where: { acao: "recarga.confirmar" } }), await M.Auditoria.count({ where: { acao: "recarga.recusar" } })], [2, 1]);
  assert.equal((await l.n.get(url)).status, 401); assert.equal((await l.n.post(`${url}/${a.id}/confirmar`, {})).status, 401);
});
test("saldo direto: exige chave de repetição, não dobra, corrige com motivo e avisa quando o dinheiro já foi usado", async () => {
  const l = await novaEmpresa({ modo: "saldo" }), { n } = await novaEquipe(), [u] = l.unidades, url = `${URL}/unidades/${u.id}/saldo`, corpo = { valor: 300, motivo: "Dinheiro recebido na loja.", nota: "Pagou em espécie." }, h = (k) => ({ "idempotency-key": k });
  assert.equal((await n.post(url, corpo)).status, 400); assert.equal((await n.post(url, { ...corpo, motivo: "" }, h("chave-001"))).status, 400); assert.equal((await n.post(url, { ...corpo, valor: -5 }, h("chave-001"))).status, 400);
  const dois = await Promise.all([n.post(url, corpo, h("chave-001")), n.post(url, corpo, h("chave-001"))]); assert.deepEqual(dois.map((r) => [r.status, r.corpo.saldo]), [[201, 300], [201, 300]], JSON.stringify(dois[0].corpo));
  assert.equal((await n.post(url, { ...corpo, valor: 400 }, h("chave-001"))).corpo.error, "chave-repetida");
  await publicar(l, { vagas: 2 }); const c = `${URL}/movimentos/${dois[0].corpo.id}/corrigir`, k = h("chave-002"), motivo = "O valor foi lançado errado.";
  const r = await n.post(c, { motivo }, k); assert.deepEqual([r.status, r.corpo.error, r.corpo.falta], [409, "sem-fundo", 176]);
  const s = await n.post(c, { motivo, mesmoAssim: true }, k); assert.deepEqual([s.status, s.corpo.saldo], [201, -176]); assert.equal((await n.post(c, { motivo, mesmoAssim: true }, k)).corpo.saldo, -176);
  const e = (await n.get(`${URL}/caixa`)).corpo.empresas; assert.deepEqual([e.saldo, e.devendo, e.reservado], [0, 176, 176]); assert.equal((await l.n.post(url, corpo, h("chave-003"))).status, 401);
});
test("trocar o dia do repasse não muda a data do que já foi confirmado, e a folha da semana mostra essa data", async () => {
  const [l, a, eq] = [await loja(), await novoAutonomo(), await novaEquipe()]; await trabalhou(l, a);
  const { repassePrevisto } = await M.Ganho.findOne(), antes = (await eq.n.get(`${URL}/repasses/semana`)).corpo.proximo;
  await trocarRegras({ REPASSE_DIA_SEMANA: (new Date(`${repassePrevisto}T12:00Z`).getUTCDay() + 2) % 7 || 7 });
  assert.equal(antes.dia, repassePrevisto); assert.deepEqual((await eq.n.get(`${URL}/repasses/semana`)).corpo.proximo, antes);
});
