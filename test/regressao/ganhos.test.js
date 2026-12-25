/** Erros de ganhos e repasse que não podem voltar. */
process.env.PAGAMENTOS_MODO = "manual";
const [{ after, before, beforeEach, test }, { default: assert }] = await Promise.all([import("node:test"), import("node:assert/strict")]);
const { descer, limpar, modelos: M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } = await import("../apoio/index.js");
const { ganhosBase } = await import("../../src/features/ganhos/ganhos-base.service.js");
const { fecharRepasses } = await import("../../src/features/ganhos/repasse-semanal.service.js");
const { marcarPixDevolvido, marcarPixFeito } = await import("../../src/features/pagamentos/pix-manual.service.js");
const { acharPessoa, comMissao, fechar } = await import("../../src/features/participacao/participacao.service.js");
const { adiantar, agora } = await import("../../src/utils/relogio.js");
const { instante } = await import("../../src/utils/tempo.js");

before(subir); after(descer); beforeEach(limpar);
const irPara = (dia) => adiantar(instante(dia, 720) - agora());
const MOTIVO = "O banco não encontrou esta chave.";
async function confirmada(loja, a, emHoras = -30) {
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, pessoas: [[a.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: loja.conta.id, acao: "horas" }, t));
  return m;
}
const antecipar = async (a, m) => (await a.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] })).corpo.id;

// 25/12/2026. O aviso olhava só o último Pix criado: se outro tivesse saído depois, a pessoa não sabia que o anterior voltou.
test("um Pix devolvido aparece mesmo quando outro mais novo já saiu", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()];
  const velho = await antecipar(a, await confirmada(loja, a)); adiantar(6e4); const novo = await antecipar(a, await confirmada(loja, a, -50));
  await marcarPixFeito(eq.conta, novo); await marcarPixDevolvido(eq.conta, velho, MOTIVO);
  assert.equal((await ganhosBase(a.conta.id)).falhou?.id, velho);
});

// 25/12/2026. A chave do aviso era o repasse, e não a tentativa: o Pix que voltou e foi reenviado saía sem aviso.
test("Pix reenviado depois de devolvido avisa de novo que saiu", async () => {
  const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; const id = await antecipar(a, await confirmada(loja, a));
  await marcarPixFeito(eq.conta, id); await marcarPixDevolvido(eq.conta, id, MOTIVO);
  assert.equal((await eq.n.post(`/v1/equipe/dinheiro/repasses/${id}/reenviar`)).status, 200); await marcarPixFeito(eq.conta, id);
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, tipo: "antecipacao" } }), 2);
});

// 25/12/2026. A tarefa pagava tudo o que foi confirmado até o fim da sexta, mas a tela prometia a sexta seguinte.
test("hora confirmada no próprio dia do repasse sai no dia que a tela mostrou, uma semana depois", async () => {
  irPara("2027-03-05"); const [loja, a] = [await novaEmpresa(), await novoAutonomo()]; await confirmada(loja, a);
  assert.equal((await ganhosBase(a.conta.id)).next.date, "2027-03-12"); await fecharRepasses(); irPara("2027-03-06"); await fecharRepasses(); assert.equal(await M.Repasse.count(), 0);
  irPara("2027-03-12"); await fecharRepasses(); assert.equal((await M.Repasse.findOne()).dia, "2027-03-12");
});

// 25/12/2026. O gráfico andava de sete em sete dias a partir do próximo Pix: trocar o dia no painel sumia com os Pix antigos.
test("trocar o dia do repasse não tira Pix antigo do gráfico, e a semana sem Pix continua vazia", async () => {
  irPara("2027-03-01"); const [loja, a] = [await novaEmpresa(), await novoAutonomo()];
  await confirmada(loja, a); irPara("2027-03-05"); await fecharRepasses(); irPara("2027-03-15"); await confirmada(loja, a); irPara("2027-03-19"); await fecharRepasses();
  await trocarRegras({ REPASSE_DIA_SEMANA: 3 }); await confirmada(loja, a);
  const { semanas } = (await a.n.get("/v1/autonomo/ganhos/analise?periodo=tudo")).corpo;
  assert.deepEqual(semanas.slice(-4).map((s) => [s.date, !!s.empty]), [["2027-03-05", false], ["2027-03-12", true], ["2027-03-19", false], ["2027-03-24", false]]); assert.equal(semanas.length, 6);
});

// 25/12/2026. O retido no dia do repasse ficava com o dia vencido: ao ser liberado, sairia sozinho na manhã seguinte, fora do dia prometido.
test("valor retido no dia do repasse vai para o seguinte, e não para um dia qualquer", async () => {
  irPara("2027-03-01"); const [loja, a, eq] = [await novaEmpresa(), await novoAutonomo(), await novaEquipe()]; await confirmada(loja, a);
  const r = await M.Retencao.create({ ganhoId: (await M.Ganho.findOne()).id, motivo: "O check-in foi feito longe da loja.", situacao: "analise", texto: "", por: eq.conta.id });
  irPara("2027-03-05"); await fecharRepasses(); await r.update({ situacao: "liberado", resolvidaEm: agora() });
  irPara("2027-03-08"); await fecharRepasses(); assert.equal(await M.Repasse.count(), 0);
  irPara("2027-03-12"); await fecharRepasses(); assert.equal((await M.Repasse.findOne()).dia, "2027-03-12");
});
