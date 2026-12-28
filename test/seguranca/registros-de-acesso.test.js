/** Excluir a conta encerra as sessões na hora e guarda só IP, entrada e último uso, sem dizer de quem, por 6 meses. Só a equipe vê, e fica na auditoria. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { apagarVencidos, referenciaDe, trocarSessoesPorRegistros } from "../../src/features/registros-acesso/registros-acesso.service.js";
import { limpar as limpeza } from "../../src/features/tarefas/limpeza.service.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, novoGestor, SENHA, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const URL = "/v1/equipe/registros-de-acesso", MOTIVO = "Ordem judicial do processo de teste.", IP = "203.0.113.7";
const meses = (n) => { const d = new Date(agora()); d.setMonth(d.getMonth() - n); return d; };
const registro = (conta, ultimoAcesso) => M.RegistroAcesso.create({ referencia: referenciaDe(conta.id), ip: IP, entrouEm: ultimoAcesso, ultimoAcesso });
async function sair(p) { await p.conta.update({ senhaHash: await guardarSenha(SENHA) }); await M.Sessao.update({ ip: IP }, { where: { contaId: p.conta.id } }); const r = await p.n.post("/v1/conta/excluir", { senha: SENHA, confirmacao: "EXCLUIR" }); assert.equal(r.status, 204, JSON.stringify(r.corpo)); }

test("excluir a conta: a sessão para na hora, e fica só o mínimo, sem nada que diga de quem é", async () => {
  const e = await novaEmpresa(); for (const [p, rota] of [[await novoAutonomo(), "/v1/autonomo/base"], [await novoGestor(e.empresa, "gerente"), "/v1/empresa/base"]]) {
    const dados = [p.conta.id, p.conta.email, p.autonomo?.nome ?? p.gestor.nome]; await M.Sessao.create({ contaId: p.conta.id, tokenHash: `velha-${p.conta.id}`, ip: IP, ultimoAcesso: meses(7) }); await sair(p);
    assert.equal((await p.n.get(rota)).status, 401); assert.equal(await M.Sessao.count({ where: { contaId: p.conta.id } }), 0);
    const guardados = await M.RegistroAcesso.findAll({ where: { referencia: referenciaDe(p.conta.id) }, raw: true }); assert.equal(guardados.length, 1, "o que já passou do prazo não é guardado"); assert.deepEqual(Object.keys(guardados[0]).toSorted(), ["entrouEm", "guardaMeses", "id", "ip", "referencia", "ultimoAcesso"]); assert.equal(guardados[0].ip, IP);
    for (const d of dados) assert.ok(!JSON.stringify(guardados).includes(d), d);
  }
});
test("só a equipe consulta, com motivo, e a consulta fica na auditoria mesmo sem nada para mostrar", async () => {
  const p = await novoAutonomo(), outra = await novoAutonomo(), loja = await novaEmpresa(), eq = await novaEquipe(); await sair(p);
  for (const n of [outra.n, loja.n]) assert.equal((await n.post(URL, { conta: p.conta.id, motivo: MOTIVO })).status, 401); assert.equal((await eq.n.post(URL, { conta: p.conta.id })).status, 400); assert.equal(await M.Auditoria.count({ where: { acao: "acesso.ver-registros" } }), 0);
  const { corpo } = await eq.n.post(URL, { conta: p.conta.id, motivo: MOTIVO }); assert.deepEqual([corpo.guardaMeses, corpo.itens.length, Object.keys(corpo.itens[0]).toSorted()], [6, 1, ["entrouEm", "ip", "ultimoAcesso"]]);
  assert.deepEqual((await eq.n.post(URL, { conta: outra.conta.id, motivo: MOTIVO })).corpo.itens, []);
  const logs = await M.Auditoria.findAll({ where: { acao: "acesso.ver-registros" }, order: ["id"] }); assert.deepEqual(logs.map((l) => [l.contaId, l.alvo, l.detalhe]), [[eq.conta.id, p.conta.id, { motivo: MOTIVO, quantos: 1, documentos: 0 }], [eq.conta.id, outra.conta.id, { motivo: MOTIVO, quantos: 0, documentos: 0 }]]);
});
test("contas excluídas: autônomo e gestor, só código, tipo e dias; passado o prazo saem, e abrir fica na auditoria", async () => {
  const eq = await novaEquipe(), e = await novaEmpresa(), a = await novoAutonomo(), g = await novoGestor(e.empresa, "gerente"), fica = await novoAutonomo(), semAcesso = await novoAutonomo();
  assert.deepEqual((await eq.n.get(URL)).corpo, { itens: [], proximo: null, total: 0 });
  const dados = [a.conta.email, g.conta.email, a.autonomo.nome, g.gestor.nome, IP, referenciaDe(a.conta.id)]; await registro(fica.conta, agora()); await semAcesso.conta.update({ excluidaEm: agora() }); await sair(a); adiantar(1000); await sair(g);
  for (const n of [fica.n, e.n]) assert.equal((await n.get(URL)).status, 401);
  const { status, corpo } = await eq.n.get(URL), hoje = diaEm(agora()), ate = async (c) => { const d = new Date((await M.RegistroAcesso.findOne({ where: { referencia: referenciaDe(c.id) } })).ultimoAcesso); return (await M.sequelize.query("SELECT CAST(:d AS timestamptz) + interval '6 months' AS ate", { replacements: { d }, plain: true })).ate; };
  assert.equal(status, 200); assert.deepEqual(corpo, { itens: [{ conta: g.conta.id, codigo: g.conta.id.slice(0, 8), tipo: "gestor", excluidaEm: hoje, ate: diaEm(await ate(g.conta)) }, { conta: a.conta.id, codigo: a.conta.id.slice(0, 8), tipo: "autonomo", excluidaEm: hoje, ate: diaEm(await ate(a.conta)) }], proximo: null, total: 2 });
  for (const d of dados) assert.ok(!JSON.stringify(corpo).includes(d), d);
  const [p1, p2] = [(await eq.n.get(`${URL}?limite=1`)).corpo, (await eq.n.get(`${URL}?limite=1&cursor=1`)).corpo]; assert.deepEqual([p1.itens[0].conta, p1.proximo, p2.itens[0].conta, p2.proximo], [g.conta.id, "1", a.conta.id, null]);
  // A etiqueta com o número não abre a lista: não vem nenhum código e nada entra na auditoria.
  for (let i = 0; i < 3; i++) assert.deepEqual((await eq.n.get(`${URL}?contar=sim`)).corpo, { itens: [], proximo: null, total: 2 }); assert.equal((await eq.n.get(`${URL}?contar=1`)).status, 400);
  assert.equal((await eq.n.post(URL, { conta: p1.itens[0].conta, motivo: MOTIVO })).corpo.itens.length, 1);
  const logs = await M.Auditoria.findAll({ where: { acao: "acesso.ver-excluidas" }, order: ["id"] }); assert.deepEqual(logs.map((l) => [l.contaId, l.detalhe]), [[0, 0], [2, 2], [1, 2], [1, 2]].map(([quantas, total]) => [eq.conta.id, { quantas, total }]));
  // Passado o prazo, some mesmo antes da limpeza; o acesso mais novo é o que conta.
  await M.RegistroAcesso.update({ ultimoAcesso: meses(7) }, { where: { referencia: referenciaDe(a.conta.id) } }); await registro(g.conta, meses(7)); assert.deepEqual((await eq.n.get(URL)).corpo.itens.map((i) => i.conta), [g.conta.id]);
});
test("a limpeza apaga depois de 6 meses, em lotes; com alerta aberto ou confirmado, espera a equipe", async () => {
  const [livre, presa] = [await novoAutonomo(), await novoAutonomo()], e = await novaEmpresa(), a = await M.Alerta.create({ contaId: presa.conta.id, origem: "documento", alvo: presa.conta.id, doc: "selfie", recusa: "suspeita", nota: "Teste do prazo de guarda.", trava: true, situacao: "aberto", abertoEm: agora() }), b = await M.Alerta.create({ contaId: (await novoGestor(e.empresa, "dono")).conta.id, empresaId: e.empresa.id, origem: "documento", alvo: e.empresa.id, doc: "contrato-social", recusa: "suspeita", nota: "Teste do prazo de guarda.", trava: false, situacao: "aberto", abertoEm: agora() });
  await M.RegistroAcesso.bulkCreate(Array.from({ length: 1100 }, () => ({ referencia: referenciaDe(livre.conta.id), ip: IP, entrouEm: meses(8), ultimoAcesso: meses(7) }))); const novo = await registro(livre.conta, new Date(+meses(6) + 864e5)); for (const c of [presa.conta, e.conta]) await registro(c, meses(7));
  const restam = async () => (await M.RegistroAcesso.findAll()).map((r) => r.referencia).toSorted(), refs = (...c) => c.map((x) => referenciaDe(x.id)).toSorted();
  await limpeza(); assert.deepEqual(await restam(), refs(livre.conta, presa.conta, e.conta)); await a.update({ situacao: "confirmado" }); await b.update({ situacao: "limpo" }); await apagarVencidos(); assert.deepEqual(await restam(), refs(livre.conta, presa.conta));
  await a.update({ situacao: "limpo" }); await apagarVencidos(); assert.deepEqual((await M.RegistroAcesso.findAll()).map((r) => r.id), [novo.id]);
});
test("se a exclusão falha no meio, as sessões continuam e nada é guardado", async () => {
  const p = await novoAutonomo(); await assert.rejects(M.sequelize.transaction(async (t) => { await trocarSessoesPorRegistros(p.conta.id, t); throw new Error("caiu"); }), /caiu/);
  assert.deepEqual([await M.Sessao.count({ where: { contaId: p.conta.id } }), await M.RegistroAcesso.count()], [1, 0]); assert.equal((await p.n.get("/v1/autonomo/base")).status, 200);
});
