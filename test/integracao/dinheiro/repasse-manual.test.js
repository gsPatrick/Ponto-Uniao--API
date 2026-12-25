/** Pagamento à mão: a taxa da antecipação, o prazo, o que a equipe marca e o que a pessoa vê. */
process.env.PAGAMENTOS_MODO = "manual";
const [{ after, before, beforeEach, test }, { default: assert }] = await Promise.all([import("node:test"), import("node:assert/strict")]);
const { SENHA, descer, limpar, modelos: M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } = await import("../../apoio/index.js");
const { enviados } = await import("../../../src/providers/email/index.js");
const { REGRAS_PADRAO } = await import("../../../src/config/regras.js");
const { ganhosBase } = await import("../../../src/features/ganhos/ganhos-base.service.js");
const { repasseNovo } = await import("../../../src/features/ganhos/repasse-previsto.service.js");
const { fecharRepasses } = await import("../../../src/features/ganhos/repasse-semanal.service.js");
const { previstoPara } = await import("../../../src/features/pagamentos/antecipacao-conta.service.js");
const { acharPessoa, comMissao, fechar } = await import("../../../src/features/participacao/participacao.service.js");
const { conferirPendentes } = await import("../../../src/features/pagamentos/conferir.service.js");
const { marcarPixDevolvido, marcarPixFeito } = await import("../../../src/features/pagamentos/pix-manual.service.js");
const { proximoRepasse } = await import("../../../src/utils/calendario.js");
const { guardarSenha } = await import("../../../src/utils/cripto.js");
const { adiantar, agora } = await import("../../../src/utils/relogio.js");
const { diaEm, instante, momentoEm } = await import("../../../src/utils/tempo.js");

before(subir); after(descer);
beforeEach(async () => { adiantar(0); await limpar(); });
const feita = async (loja, a, { emHoras = -30, centavos = 8000, ...extra } = {}) => {
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, pessoas: [[a.conta, "finalizada", { minutos: 240, valorCentavos: centavos, horasOkEm: agora() }]], ...extra });
  await M.Ganho.create({ contaId: a.conta.id, participacaoId: (await M.Participacao.findOne({ where: { missaoId: m.id } })).id, missaoId: m.id, centavos, ...(await repasseNovo()) }); // pelo relógio do teste, e não pelo do banco
  return m;
};
const confirmar = async (loja, a, emHoras = -30) => { const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, pessoas: [[a.conta, "presente"]] }); await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: loja.conta.id, acao: "horas" }, t)); return M.Ganho.findOne({ where: { missaoId: m.id } }); };
const paraDia = (dia, h = 12) => adiantar(instante(dia, h * 60) - agora());
const antecipar = (a, ms) => a.n.post("/v1/autonomo/antecipacoes", { missoes: ms.map((m) => m.id) });

test("antecipar: a prévia e o pedido dão a mesma conta, e o Pix espera a equipe", async () => {
  paraDia(diaEm(agora())); // meio-dia: a hora que passa aqui não pode virar o mês da lista
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()]; const ms = [await feita(loja, a), await feita(loja, a, { emHoras: -50, centavos: 7200 })];
  const p = (await a.n.get("/v1/autonomo/antecipacoes/previa")).corpo;
  assert.deepEqual([p.total, p.fee, p.net, p.ate], [152, 3.04, 148.96, momentoEm(previstoPara(agora(), REGRAS_PADRAO))]);
  const r = await antecipar(a, ms); assert.equal(r.status, 201);
  assert.deepEqual([r.corpo.situacao, r.corpo.fee, r.corpo.total, r.corpo.ate], ["enviando", 3.04, 148.96, p.ate]);
  adiantar(36e5); await conferirPendentes(); assert.equal((await M.Repasse.findOne()).situacao, "enviando", "nenhuma tarefa conclui sozinha");
  const g = (await a.n.get("/v1/autonomo/ganhos")).corpo; assert.deepEqual([g.ready, g.advances[0].situacao], [0, "enviando"]);
  assert.equal((await a.n.get("/v1/autonomo/ganhos/informe")).corpo.total, 0, "o informe só conta o que foi pago");
  assert.equal((await antecipar(a, ms)).corpo.error, "ja-paga");
});

test("taxa maior que o valor: não deixa antecipar", async () => {
  await trocarRegras({ TAXA_ANTECIPACAO_PCT: 100 }); const [loja, a] = [await novaEmpresa(), await novoAutonomo()]; const m = await feita(loja, a);
  assert.equal((await antecipar(a, [m])).corpo.error, "sem-valor"); assert.equal(await M.Repasse.count(), 0);
});

test("devolvido: o valor volta, a pessoa vê o motivo, e vale também depois de marcado como feito", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; const m = await feita(loja, a); const { corpo } = await antecipar(a, [m]);
  const motivo = "O banco não encontrou esta chave.";
  assert.equal((await marcarPixDevolvido(eq.conta, corpo.id, motivo)).repetido, false); assert.equal((await marcarPixDevolvido(eq.conta, corpo.id, motivo)).repetido, true);
  const b = await ganhosBase(a.conta.id); assert.deepEqual([b.falhou.id, b.falhou.motivo, b.next.items.length, b.advances.length], [corpo.id, motivo, 1, 0]);
  await assert.rejects(marcarPixFeito(eq.conta, corpo.id), { code: "pix-devolvido" });
  adiantar(6e4); const outro = (await antecipar(a, [m])).corpo; assert.equal((await ganhosBase(a.conta.id)).falhou, null, "pediu de novo: o aviso antigo sai");
  await marcarPixFeito(eq.conta, outro.id); adiantar(864e5); await marcarPixDevolvido(eq.conta, outro.id, motivo);
  const fim = await ganhosBase(a.conta.id); assert.deepEqual([fim.falhou.id, fim.next.items[0].mission], [outro.id, m.id]);
  assert.equal(await M.Ganho.count({ where: { repasseId: null } }), 1); assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, tipo: "pixVoltou" } }), 2);
});

test("repasse semanal: sem taxa, uma vez, e espera a equipe; a chave trocada antes vale para ele", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; await a.conta.update({ senhaHash: await guardarSenha(SENHA) }); await feita(loja, a);
  const dia = proximoRepasse(diaEm(agora())); paraDia(dia); await fecharRepasses(); await fecharRepasses();
  const [r, ...resto] = await M.Repasse.findAll(); assert.deepEqual([resto.length, r.tipo, r.centavos, r.taxaCentavos, r.situacao], [0, "semanal", 8000, 0, "enviando"]);
  assert.equal((await a.n.put("/v1/autonomo/pix", { tipo: "email", chave: "nova@exemplo.com", senha: SENHA })).status, 200);
  await r.reload(); assert.equal(r.chaveMascarada, "no•••@exemplo.com");
  const { alerta } = await marcarPixFeito(eq.conta, r.id).then(() => assert.fail("a chave mudou: tem de pedir a conferência"), (e) => { assert.equal(e.code, "conferir-chave"); return e.extra; }); await marcarPixFeito(eq.conta, r.id, "", alerta.trocadaEm);
  assert.equal((await ganhosBase(a.conta.id)).paid[0].situacao, "pago");
});

test("troca do dia do repasse: o ganho antigo fica no dia dele, o novo da mesma pessoa segue o novo", async () => {
  paraDia("2027-03-01"); const [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  const x = await confirmar(loja, a); assert.deepEqual([x.repassePrevisto, x.regraVersao], ["2027-03-05", 1]);
  const versao = await trocarRegras({ REPASSE_DIA_SEMANA: 3 }); const y = await confirmar(loja, a, -50); assert.deepEqual([y.repassePrevisto, y.regraVersao], ["2027-03-03", versao]);
  await x.reload(); assert.equal(x.repassePrevisto, "2027-03-05");
  const { next } = await ganhosBase(a.conta.id); assert.deepEqual([next.date, next.total, next.later], ["2027-03-03", y.centavos / 100, [{ date: "2027-03-05", total: x.centavos / 100, n: 1 }]]);
  assert.deepEqual(next.items.map((i) => i.repasse).sort(), ["2027-03-03", "2027-03-05"]);
  for (const d of ["2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05"]) { paraDia(d); await fecharRepasses(); }
  const rs = await M.Repasse.findAll({ order: [["dia", "ASC"]] }); assert.deepEqual(rs.map((r) => [r.dia, r.centavos]), [["2027-03-03", y.centavos], ["2027-03-05", x.centavos]]);
});

test("a tarefa atrasou dois repasses: um Pix para cada dia; sem chave ou retido vai para o seguinte, pela regra do ganho", async () => {
  paraDia("2027-03-01"); const [loja, a, b] = [await novaEmpresa(), await novoAutonomo(), await novoAutonomo()];
  await confirmar(loja, a); const g = await confirmar(loja, b); await b.conta.sequelize.query("UPDATE autonomos SET pix_cifrado = NULL WHERE conta_id = :id", { replacements: { id: b.conta.id } });
  await trocarRegras({ REPASSE_DIA_SEMANA: 1 }); await confirmar(loja, a, -50); // segunda, dia 8
  paraDia("2027-03-09"); await fecharRepasses(); assert.deepEqual((await M.Repasse.findAll({ order: [["dia", "ASC"]] })).map((r) => r.dia), ["2027-03-05", "2027-03-08"]);
  await g.reload(); assert.deepEqual([g.repasseId, g.repassePrevisto], [null, "2027-03-12"], "sexta, a regra em que nasceu");
});

test("regra trocada entre a prévia e o pedido: 409 com os valores novos, e nada sai; depois vale o que foi confirmado", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()]; const [m1, m2] = [await feita(loja, a), await feita(loja, a, { emHoras: -50 })];
  const pedir = (m, visto) => a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id], visto });
  const antes = (await a.n.get(`/v1/autonomo/antecipacoes/previa?missoes=${m1.id}`)).corpo; const visto = { fee: antes.fee, ate: antes.ate };
  const um = await pedir(m1, visto); assert.equal(um.status, 201);
  const versao = await trocarRegras({ TAXA_ANTECIPACAO_PCT: 5, ANTECIPACAO_ATE_H: 18 });
  const nao = await pedir(m2, visto); assert.deepEqual([nao.status, nao.corpo.error, nao.corpo.novos.fee, nao.corpo.novos.pct], [409, "regra-mudou", 4, 5]); assert.match(nao.corpo.novos.ate, /T18:00$/); assert.equal(await M.Repasse.count(), 1);
  const dois = await pedir(m2, { fee: nao.corpo.novos.fee, ate: nao.corpo.novos.ate }); assert.equal(dois.status, 201);
  const [x, y] = await M.Repasse.findAll({ order: [["criadoEm", "ASC"]] }); assert.deepEqual([x.regraVersao, x.taxaCentavos, y.regraVersao, y.taxaCentavos], [versao - 1, 160, versao, 400]);
  const { advances } = (await ganhosBase(a.conta.id)); const de = (id) => advances.find((p) => p.id === id);
  assert.deepEqual([de(x.id).ate, de(x.id).pct, de(x.id).fee], [antes.ate, 2, 1.6], "o primeiro continua como foi pedido"); assert.deepEqual([de(y.id).ate.slice(11), de(y.id).pct], ["18:00", 5]);
});

test("a pessoa nunca vê a taxa que a empresa paga", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()];
  const m = await feita(loja, a, { taxaPct: 10 }); await feita(loja, a, { emHoras: -50, taxaPct: 10 });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 20, taxaPct: 10, pessoas: [[a.conta, "reservada"]] });
  await marcarPixFeito(eq.conta, (await antecipar(a, [m])).corpo.id);
  for (const u of ["autonomo/base", "autonomo/ganhos", "autonomo/ganhos/extrato", "autonomo/ganhos/analise", "autonomo/ganhos/informe", "autonomo/ganhos/extrato.csv", "documentos", "config"]) {
    const r = await a.n.get(`/v1/${u}`); assert.equal(r.status, 200, u); const texto = typeof r.corpo === "string" ? r.corpo : JSON.stringify(r.corpo);
    assert(!/taxaPct|taxa_pct|TAXA_MISSAO|COMPANY_FEE|"8800"|88,00|:88[,}]/.test(texto), u);
  }
  const emails = enviados.filter((e) => e.para === a.conta.email); assert(emails.length); assert(!emails.some((e) => /10%|88,00/.test(e.texto)));
});
