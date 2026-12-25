/** Pix pago à mão, com dois cliques, duas pessoas da equipe ou a regra trocada no mesmo instante. */
process.env.PAGAMENTOS_MODO = "manual";
const [{ after, before, beforeEach, test }, { default: assert }] = await Promise.all([import("node:test"), import("node:assert/strict")]);
const { SENHA, descer, limpar, modelos: M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } = await import("../apoio/index.js");
const { enviados } = await import("../../src/providers/email/index.js");
const { REGRAS_PADRAO } = await import("../../src/config/regras.js");
const { ganhosBase } = await import("../../src/features/ganhos/ganhos-base.service.js");
const { repasseNovo } = await import("../../src/features/ganhos/repasse-previsto.service.js");
const { fecharRepasses } = await import("../../src/features/ganhos/repasse-semanal.service.js");
const { previstoPara } = await import("../../src/features/pagamentos/antecipacao-conta.service.js");
const { acharPessoa, comMissao, fechar } = await import("../../src/features/participacao/participacao.service.js");
const { conferirPendentes } = await import("../../src/features/pagamentos/conferir.service.js");
const { marcarPixDevolvido, marcarPixFeito } = await import("../../src/features/pagamentos/pix-manual.service.js");
const { proximoRepasse } = await import("../../src/utils/calendario.js");
const { guardarSenha } = await import("../../src/utils/cripto.js");
const { adiantar, agora } = await import("../../src/utils/relogio.js");
const { diaEm, instante, momentoEm } = await import("../../src/utils/tempo.js");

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

test("feito: uma vez só, mesmo com dois cliques juntos, com aviso, comprovante e auditoria", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; const { corpo } = await antecipar(a, [await feita(loja, a)]);
  const rs = await Promise.all([marcarPixFeito(eq.conta, corpo.id, "1.1.1.1"), marcarPixFeito(eq.conta, corpo.id, "1.1.1.1")]);
  assert.deepEqual(rs.map((r) => [r.situacao, r.repetido]).sort(), [["pago", false], ["pago", true]]); assert(rs[0].pagoEm);
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, tipo: ["pix", "antecipacao"] } }), 1); assert.equal(enviados.filter((e) => e.para === a.conta.email).length, 1);
  assert.equal(await M.Auditoria.count({ where: { acao: "pix.feito", contaId: eq.conta.id } }), 1);
  const pix = (await a.n.get(`/v1/autonomo/ganhos/pix/${corpo.id}`)).corpo; assert.equal(pix.situacao, "pago");
  await assert.rejects(marcarPixFeito(eq.conta, "00000000-0000-4000-8000-000000000000"), { code: "nao-existe" });
});

test("feito e devolvido no mesmo instante: um dos dois vence, e o valor fica em um lugar só", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; const { corpo } = await antecipar(a, [await feita(loja, a)]);
  await Promise.allSettled([marcarPixFeito(eq.conta, corpo.id), marcarPixDevolvido(eq.conta, corpo.id, "O banco não encontrou esta chave.")]);
  const r = await M.Repasse.findByPk(corpo.id), livres = await M.Ganho.count({ where: { repasseId: null } });
  assert.deepEqual([r.situacao, livres], ["falhou", 1], "devolvido vale antes ou depois do feito");
});

test("devolvido duas vezes junto: volta uma vez e avisa uma vez", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; const { corpo } = await antecipar(a, [await feita(loja, a)]);
  const rs = await Promise.all([1, 2, 3].map(() => marcarPixDevolvido(eq.conta, corpo.id, "O banco não encontrou esta chave.")));
  assert.deepEqual(rs.map((r) => r.repetido).sort(), [false, true, true]); assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, tipo: "pixVoltou" } }), 1);
});

test("dez pedidos de antecipar a mesma missão: um Pix só", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()]; const m = await feita(loja, a);
  const rs = await Promise.all(Array.from({ length: 10 }, () => antecipar(a, [m])));
  assert.equal(rs.filter((r) => r.status === 201).length, 1); assert.equal(await M.Repasse.count(), 1);
});

test("a regra muda enquanto as pessoas pedem: cada Pix tem a taxa da versão que ele diz ter", async () => {
  const loja = await novaEmpresa(), gente = await Promise.all(Array.from({ length: 8 }, () => novoAutonomo())), ms = [];
  for (const a of gente) ms.push(await feita(loja, a));
  await Promise.all([...gente.slice(0, 4).map((a, i) => antecipar(a, [ms[i]])), trocarRegras({ TAXA_ANTECIPACAO_PCT: 5 }), ...gente.slice(4).map((a, i) => antecipar(a, [ms[i + 4]]))]);
  const rs = await M.Repasse.findAll(); assert.equal(rs.length, 8); for (const r of rs) assert.equal(r.taxaCentavos, r.regraVersao === 1 ? 160 : 400);
});

test("a tarefa do repasse em duas cópias da API: um Pix por pessoa", async () => {
  const [loja, a] = [await novaEmpresa(), await novoAutonomo()]; await confirmar(loja, a); paraDia(proximoRepasse(diaEm(agora())));
  await Promise.all([fecharRepasses(), fecharRepasses(), fecharRepasses()]); assert.equal(await M.Repasse.count(), 1);
});
