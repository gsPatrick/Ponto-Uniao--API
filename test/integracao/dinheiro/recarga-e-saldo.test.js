/** Recarga conferida pela equipe, saldo posto pela equipe e a taxa aberta em cada lançamento. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { publicarRegras } from "../../../src/features/regras/regras.service.js";
import { fecharFaturas } from "../../../src/features/faturas/fechar-faturas.service.js";
import { conferirPendentes } from "../../../src/features/pagamentos/conferir.service.js";
import { confirmarRecarga, listarRecargas, recusarRecarga, abrirComprovante } from "../../../src/features/saldo/recarga-conferir.service.js";
import { adicionarSaldo, corrigirSaldo } from "../../../src/features/saldo/saldo-equipe.service.js";
import { saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { devolverSobras } from "../../../src/features/tarefas/fim-da-missao.service.js";
import { zerarSimulado } from "../../../src/providers/pagamentos/index.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { comTaxa, taxaDe } from "../../../src/utils/taxa.js";
import { comprovar, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, SENHA, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(async () => { await limpar(); zerarSimulado(); });
const DIA = 864e5, R = "/v1/empresa/saldo/recargas";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const pedir = async (loja, value = 200, u = loja.unidades[0]) => { const r = await loja.n.post(R, { unit: u.id, value }); assert.equal(r.status, 201, JSON.stringify(r.corpo)); return r.corpo; };
const fase = async (loja, id) => (await loja.n.get(`${R}/${id}`)).corpo.fase;

test("recarga: pede, diz que pagou, a equipe confirma, e confirmar duas vezes ou junto não dobra", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], eq = await novaEquipe(), r = await pedir(loja);
  assert.deepEqual([r.fase, r.valor, r.recebido, r.motivo, r.comprovante, r.minimo], ["aguardando", 200, null, "", false, 50]); assert.equal("pix" in r, true);
  await comprovar(r.id); assert.equal((await loja.n.put(`${R}/${r.id}/informada`)).corpo.fase, "conferencia"); assert.equal(await saldoDe(u.id), 0, "dizer que pagou não põe saldo");
  assert.equal((await loja.n.delete(`${R}/${r.id}`)).corpo.error, "em-conferencia");
  const fila = await listarRecargas({ fase: "conferencia" }); assert.deepEqual([fila.total, fila.itens[0].id, fila.itens[0].empresa.nome], [1, r.id, loja.empresa.nome]);
  await Promise.all([1, 2, 3].map(() => confirmarRecarga(eq.conta, r.id, {}, "::1"))); assert.equal((await confirmarRecarga(eq.conta, r.id, {}, "::1")).fase, "confirmada");
  assert.equal(await saldoDe(u.id), 20000); assert.equal(await M.Auditoria.count({ where: { acao: "recarga.confirmar" } }), 1);
  await assert.rejects(confirmarRecarga(eq.conta, r.id, { recebido: 100 }, "::1"), { code: "ja-conferida" }); await assert.rejects(recusarRecarga(eq.conta, r.id, { motivo: "x" }, "::1"), { code: "ja-conferida" });
  assert.equal((await loja.n.put(`${R}/${r.id}/informada`)).corpo.error, "ja-paga"); assert.equal((await loja.n.delete(`${R}/${r.id}`)).corpo.error, "ja-paga");
  assert.equal((await loja.n.get("/v1/empresa/saldo")).corpo.recargas[0].fase, "confirmada");
});
test("recarga recusada diz o motivo, pode ser informada de novo, e outro valor entra como chegou", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], eq = await novaEquipe(), r = await pedir(loja, 500);
  await comprovar(r.id); await loja.n.put(`${R}/${r.id}/informada`); await recusarRecarga(eq.conta, r.id, { motivo: "O Pix não apareceu na conta." }, "::1"); await recusarRecarga(eq.conta, r.id, { motivo: "outro" }, "::1");
  let v = (await loja.n.get(`${R}/${r.id}`)).corpo; assert.deepEqual([v.fase, v.motivo], ["recusada", "O Pix não apareceu na conta."]); assert.equal(await saldoDe(u.id), 0);
  v = (await loja.n.put(`${R}/${r.id}/informada`)).corpo; assert.deepEqual([v.fase, v.motivo], ["conferencia", ""]);
  await confirmarRecarga(eq.conta, r.id, { recebido: 480.5, nota: "veio menos" }, "::1"); v = (await loja.n.get(`${R}/${r.id}`)).corpo;
  assert.deepEqual([v.fase, v.valor, v.recebido], ["diferente", 500, 480.5]); assert.equal(await saldoDe(u.id), 48050); assert.equal((await listarRecargas({ fase: "diferente" })).total, 1);
});
test("recarga vence sozinha, menos a que já foi paga; cancelar é só da que ninguém pagou", async () => {
  const loja = await novaEmpresa(), eq = await novaEquipe(), [a, b, c] = [await pedir(loja, 200), await pedir(loja, 300), await pedir(loja, 400)];
  await comprovar(b.id); await loja.n.put(`${R}/${b.id}/informada`); assert.equal((await loja.n.delete(`${R}/${c.id}`)).corpo.fase, "cancelada"); assert.equal((await loja.n.put(`${R}/${c.id}/informada`)).corpo.error, "recarga-cancelada"); await assert.rejects(recusarRecarga(eq.conta, c.id, { motivo: "x" }), { code: "recarga-cancelada" });
  adiantar(10 * DIA); await conferirPendentes(); assert.deepEqual([await fase(loja, a.id), await fase(loja, b.id)], ["vencida", "conferencia"]);
  for (const f of ["vencida", "conferencia", "cancelada"]) assert.equal((await listarRecargas({ fase: f })).total, 1, f);
  await comprovar(a.id); assert.equal((await loja.n.put(`${R}/${a.id}/informada`)).corpo.fase, "conferencia", "pagou tarde"); await confirmarRecarga(eq.conta, a.id); assert.equal(await saldoDe(loja.unidades[0].id), 20000);
});
test("comprovante: só da própria empresa, troca o anterior, e a equipe abre com registro", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila"] }), outra = await novaEmpresa(), eq = await novaEquipe(), r = await pedir(loja), url = `${R}/${r.id}/comprovante`;
  assert.equal((await loja.n.get(url)).status, 404); const e = (await loja.n.post(url)).corpo; const env = await loja.n.put(e.enviarPara, PNG, { "content-type": "image/png" }); assert.equal(env.status, 200, JSON.stringify(env.corpo));
  assert.equal((await loja.n.get(url)).status, 200); assert.equal((await loja.n.get("/v1/empresa/saldo")).corpo.recargas[0].comprovante, true);
  const fin = await novoGestor(loja.empresa, "financeiro"), gerente = await novoGestor(loja.empresa, "gerente"), finVila = await novoGestor(loja.empresa, "financeiro", loja.unidades[1].id);
  assert.equal((await fin.n.get(url)).status, 200); assert.equal((await gerente.n.get(url)).status, 403); for (const n of [outra.n, finVila.n]) for (const [m, x] of [["get", url], ["post", url], ["put", `${R}/${r.id}/informada`], ["delete", `${R}/${r.id}`], ["get", `${R}/${r.id}`]]) assert.equal((await n[m](x)).status, 404, `${m} ${x}`);
  assert.match((await abrirComprovante(eq.conta, r.id, "::1")).mime, /^image\//); assert.equal(await M.Auditoria.count({ where: { acao: "arquivo.abrir" } }), 1);
});
test("saldo posto pela equipe: entra uma vez, a empresa vê o motivo, e corrigir é outro lançamento", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], eq = await novaEquipe(), dados = { unidadeId: u.id, valor: 300, motivo: "Pago por fora", nota: "falei com a Sônia" };
  const [m] = await Promise.all([1, 2].map(() => adicionarSaldo(eq.conta, dados, "k1", "::1"))); assert.equal(await saldoDe(u.id), 30000); await assert.rejects(adicionarSaldo(eq.conta, { ...dados, valor: 400 }, "k1"), { code: "chave-repetida" });
  const s = (await loja.n.get("/v1/empresa/saldo")).corpo; assert.deepEqual([s.itens[0].text, s.itens[0].detail, s.itens[0].by], ["Saldo adicionado", "Pago por fora", "Ponto União"]); assert.ok(!JSON.stringify(s).includes("Sônia"));
  await corrigirSaldo(eq.conta, m.id, { valor: 50, motivo: "Valor errado" }, "c1"); await corrigirSaldo(eq.conta, m.id, { valor: 50, motivo: "Valor errado" }, "c1"); assert.equal(await saldoDe(u.id), 25000);
  await assert.rejects(corrigirSaldo(eq.conta, m.id, { valor: 251, motivo: "x" }, "c2"), { code: "valor" });
  await M.Movimento.create({ unidadeId: u.id, tipo: "missao", centavos: -20000, texto: "x", chave: randomUUID(), em: new Date() });
  await assert.rejects(corrigirSaldo(eq.conta, m.id, { motivo: "x" }, "c3"), (e) => e.code === "sem-fundo" && e.message.includes("200,00")); assert.equal(await saldoDe(u.id), 5000);
  assert.equal((await corrigirSaldo(eq.conta, m.id, { motivo: "x", mesmoAssim: true }, "c3")).saldo, -200); await assert.rejects(corrigirSaldo(eq.conta, m.id, { motivo: "x" }, "c4"), { code: "valor" });
  assert.deepEqual([await M.Auditoria.count({ where: { acao: "saldo.adicionar" } }), await M.Auditoria.count({ where: { acao: "saldo.corrigir" } })], [1, 2]);
});
test("a conta inteira: publicar, falta, sair antes, hora extra, lugar vazio e cancelar. O livro bate com o custo", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], eq = await novaEquipe(), gente = []; for (let i = 0; i < 3; i++) gente.push(await novoAutonomo());
  await adicionarSaldo(eq.conta, { unidadeId: u.id, valor: 5000, motivo: "x" }, "a");
  const dia = new Date(Date.now() + 3 * DIA).toISOString().slice(0, 10), corpo = { unit: u.id, roleId: "caixa", days: [dia], start: 9, hours: 4, seats: 5, bonus: 0, notes: "", needs: null, perks: [] };
  const p = await loja.n.post("/v1/empresa/missoes", corpo); assert.equal(p.status, 201, JSON.stringify(p.corpo)); const c = await loja.n.post("/v1/empresa/missoes", { ...corpo, start: 14 }); assert.equal(c.status, 201);
  const m = await M.Missao.findByPk(p.corpo.ids[0]), valor = (min) => Math.round((m.valorHoraCentavos * min) / 60), custo = (min) => comTaxa(valor(min), 10); assert.equal(m.taxaPct, 10); assert.equal(m.pagaAntes, true, "empresa que tinha fatura também paga antes");
  assert.equal(await saldoDe(u.id), 500000 - 10 * custo(240)); assert.equal((await loja.n.delete(`/v1/empresa/missoes/${c.corpo.ids[0]}`)).status, 200); assert.ok((await M.Missao.findByPk(c.corpo.ids[0])).canceladaEm);
  assert.equal(await saldoDe(u.id), 500000 - 5 * custo(240), "cancelar devolve o valor e a taxa de todos");
  const [saiu, extra, faltou] = gente; for (const [a, x] of [[saiu, {}], [extra, { extraMin: 60, extraEstado: "aceita" }], [faltou, {}]]) await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "presente", ...x });
  const { devolver } = await import("../../../src/features/participacao/participacao.service.js"); const { custoDe } = await import("../../../src/utils/taxa.js"); const { lancar } = await import("../../../src/features/saldo/saldo-lancar.service.js");
  await comMissao(m.id, async (x, t) => { const e = acharPessoa(x, extra.conta.id); await devolver(x, custoDe(x, 240) - custoDe(x, 300), "Hora extra", { chave: `extra:${randomUUID()}`, participacaoId: e.id, podeFaltar: true }, t); await fechar(x, e, 300, { por: loja.conta.id, acao: "horas" }, t); });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, saiu.conta.id), 137, { por: loja.conta.id, acao: "horas" }, t));
  await comMissao(m.id, async (x, t) => { const f = acharPessoa(x, faltou.conta.id); await f.update({ situacao: "falta" }, { transaction: t }); await devolver(x, custoDe(x, 240), "Falta", { chave: `falta:${f.id}`, participacaoId: f.id }, t); });
  adiantar(5 * DIA); await devolverSobras(); void lancar;
  assert.equal(await saldoDe(u.id), 500000 - custo(300) - custo(137), "só sai o que foi trabalhado, com a taxa de cada pessoa");
  const s = (await loja.n.get("/v1/empresa/saldo?limite=200")).corpo, cent = (v) => Math.round(v * 100), daMissao = s.itens.filter((v) => v.fee !== undefined);
  assert.ok(s.itens.filter((v) => ["missao", "estorno"].includes(v.kind)).every((v) => v.fee !== undefined && cent(v.people) + cent(v.fee) === cent(v.value)), JSON.stringify(s.itens));
  assert.equal(daMissao.reduce((t, v) => t + cent(v.people), 0), -(valor(300) + valor(137))); assert.equal(daMissao.reduce((t, v) => t + cent(v.fee), 0), -(taxaDe(valor(300), 10) + taxaDe(valor(137), 10)));
  const e = (await loja.n.get("/v1/empresa/estornos?limite=200")).corpo; assert.equal(e.origem, "saldo"); assert.ok(e.motivos.some((x) => x.id === "Lugares não ocupados")); assert.ok(e.itens.every((x) => x.fee > 0));
  assert.match((await loja.n.get("/v1/empresa/saldo.csv")).corpo.toString(), /Pessoas;Taxa do Ponto União;Valor/); assert.match((await loja.n.get("/v1/empresa/gastos.csv")).corpo.toString(), /Taxa do Ponto União;Total/);
});
test("regra trocada no painel: a recarga pedida segue a antiga, e a próxima, da mesma pessoa, segue a nova", async () => {
  const eq = await novaEquipe(); await eq.conta.update({ senhaHash: await guardarSenha(SENHA) }); const trocar = (valores) => publicarRegras(eq.conta, { valores, motivo: "x", senha: SENHA });
  const loja = await novaEmpresa(), antes = await pedir(loja, 60); assert.equal(antes.pix, null, "sem dados cadastrados, ninguém fica travado");
  await trocar({ RECARGA_MIN: 100, RECARGA_DIAS: 7, RECEBER: { chave: "pix@exemplo.com", titular: "Titular Um", banco: "", instrucao: "" } });
  const novo = await pedir(loja, 100); assert.equal((await loja.n.post(R, { unit: loja.unidades[0].id, value: 60 })).status >= 400, true, "60 já é menos que o mínimo novo"); await trocar({ RECEBER: { chave: "outra@exemplo.com", titular: "Titular Dois", banco: "", instrucao: "" } });
  const [a, b] = [(await loja.n.get(`${R}/${antes.id}`)).corpo, (await loja.n.get(`${R}/${novo.id}`)).corpo];
  assert.deepEqual([a.minimo, a.pix.titular, b.minimo, b.pix.titular], [50, "Titular Dois", 100, "Titular Um"], "sem destino gravado, mostra o de agora"); const dias = (r) => Math.round((new Date(r.venceEm) - new Date(r.criadaEm)) / DIA); assert.deepEqual([dias(a), dias(b)], [3, 7]);
  const gravadas = await M.Cobranca.findAll({ order: ["criadoEm"] }); assert.deepEqual(gravadas.map((c) => c.regraVersao), [1, 2]);
});
test("saldo ou fatura: a missão nascida com fatura ainda é cobrada depois que a regra volta para saldo, e só ela", async () => {
  const loja = await novaEmpresa(), u = loja.unidades[0], a = await novoAutonomo(), eq = await novaEquipe();
  await trocarRegras({ FATURA_LIGADA: true }); const base = { unit: u.id, roleId: "caixa", start: 9, hours: 4, seats: 1, bonus: 0, notes: "", needs: null, perks: [] }, dia = (n) => new Date(Date.now() + n * DIA).toISOString().slice(0, 10);
  const x = await loja.n.post("/v1/empresa/missoes", { ...base, days: [dia(2)] }); assert.equal(x.status, 201, JSON.stringify(x.corpo));
  await trocarRegras({ FATURA_LIGADA: false }); await adicionarSaldo(eq.conta, { unidadeId: u.id, valor: 1000, motivo: "x" }, "f"); const y = await loja.n.post("/v1/empresa/missoes", { ...base, days: [dia(3)] }); assert.equal(y.status, 201, JSON.stringify(y.corpo));
  const ms = await M.Missao.findAll({ order: ["inicioEm"] }); assert.deepEqual(ms.map((m) => m.pagaAntes), [false, true]);
  for (const m of ms) { await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "presente", regraVersao: m.regraVersao }); await comMissao(m.id, (z, t) => fechar(z, acharPessoa(z, a.conta.id), 240, { por: loja.conta.id, acao: "horas" }, t)); }
  adiantar(40 * DIA); await fecharFaturas(); const [f, ...mais] = await M.Fatura.findAll({ include: "itens" }); assert.equal(mais.length, 0); assert.deepEqual(f.itens.map((i) => i.missaoId), [ms[0].id]);
  assert.equal(f.totalCentavos, comTaxa(f.itens[0].centavos, 10));
});
// 28/12/2026: a empresa avisava que pagou sem mandar o comprovante, e a equipe não tinha o que olhar.
test("sem comprovante não dá para avisar que pagou; a regra desligada vale só para pedido novo", async () => {
  const loja = await novaEmpresa(), r = await pedir(loja), url = `${R}/${r.id}/informada`; assert.deepEqual([r.pedeComprovante, r.automatica], [true, false]);
  const nao = await loja.n.put(url); assert.deepEqual([nao.status, nao.corpo.error], [422, "falta-comprovante"]); assert.equal(await fase(loja, r.id), "aguardando");
  await M.Arquivo.create({ contaId: loja.conta.id, papel: `recarga:${r.id}`, mime: "", situacao: "esperando" }); assert.equal((await loja.n.put(url)).status, 422, "envio que não terminou não conta");
  await trocarRegras({ RECARGA_COMPROVANTE: false }); assert.equal((await loja.n.put(url)).status, 422, "o pedido antigo segue a regra dele");
  const livre = await pedir(loja, 300); assert.equal(livre.pedeComprovante, false); assert.equal((await loja.n.put(`${R}/${livre.id}/informada`)).corpo.fase, "conferencia");
  await comprovar(r.id); assert.equal((await loja.n.put(url)).corpo.fase, "conferencia"); await trocarRegras({ RECARGA_COMPROVANTE: true });
  const { itens } = await listarRecargas({ fase: "conferencia" }); assert.deepEqual(Object.fromEntries(itens.map((x) => [x.id, [x.modo, !!x.comprovante]])), { [r.id]: ["manual", true], [livre.id]: ["manual", false] });
});
