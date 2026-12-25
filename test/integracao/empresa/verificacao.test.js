/** Suspeita em documento de empresa: trava só publicar e aumentar lugares, na empresa inteira, até a equipe limpar o alerta. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { contaEmVerificacao, empresaEmVerificacao } from "../../../src/features/alertas/alertas.service.js";
import { esvaziarConta } from "../../../src/features/conta-encerrar/esvaziar.service.js";
import { terminarExclusoes } from "../../../src/features/conta-encerrar/excluir.service.js";
import { terminarEncerramentos } from "../../../src/features/empresa-encerrar/encerrar.service.js";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { liberarSePagou } from "../../../src/features/faturas/bloqueio.service.js";
import { regrasAgora } from "../../../src/features/regras/regras.service.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, SENHA, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", NOTA = "O carimbo do cartório foi colado por cima.", TEXTO = "A conta da empresa está em verificação. Por enquanto não dá para publicar. Se precisar, fale com o suporte.";
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, status, error) => assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo));
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start: 8, hours: 4, seats: 2, ...extra });
/** Marca pela rota da equipe, como na vida real: um documento em análise, recusado como suspeita. */
async function marcar(eq, conta, tipo = "contrato-social", recusa = "suspeita") {
  const a = await M.Arquivo.create({ contaId: conta.id, papel: `doc:${tipo}`, mime: "image/jpeg", tamanho: 9, situacao: "pronto" });
  const d = await M.Documento.create({ contaId: conta.id, tipo, situacao: "analise", pedido: false, motivo: "", arquivoId: a.id, enviadoEm: agora(), anteriores: [] });
  ok(await eq.n.post(`/v1/equipe/documentos/${d.id}/decisao`, { decisao: "recusar", recusa, nota: NOTA })); return M.Alerta.findOne({ where: { alvo: d.id } });
}
const responder = (eq, a, decisao, extra = {}) => eq.n.post(`/v1/equipe/alertas/${a.id}/decisao`, { decisao, nota: "Conferi com o cartório por telefone.", ...extra });
const comSenha = async (x) => { await x.conta.update({ senhaHash: await guardarSenha(SENHA) }); return x; }, excluir = (x) => x.n.post("/v1/conta/excluir", { senha: SENHA, confirmacao: "EXCLUIR" });
/** Com saldo de sobra, para a recusa ser sempre pela verificação. */
async function comSaldo({ saldo = true, ...opcoes } = {}) { const e = await novaEmpresa(opcoes); for (const u of saldo ? e.unidades : []) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e8, texto: "Pix", chave: `s:${u.id}` }, t)); return e; }
async function cena(opcoes) { const e = await comSaldo(opcoes), eq = await novaEquipe(); return { ...e, u: e.unidades[0], eq, marcar: (...x) => marcar(eq, e.conta, ...x) }; }

test("trava publicar e a prévia para todos os gestores e todas as unidades, com texto neutro", async () => {
  const c = await cena({ unidades: ["Centro", "Norte"] }), outro = await novoGestor(c.empresa, "dono"), daNorte = await novoGestor(c.empresa, "gerente", c.unidades[1].id), alheia = await comSaldo(); const a = await c.marcar();
  assert.deepEqual([a.empresaId, a.contaId, a.trava, a.situacao], [c.empresa.id, c.conta.id, true, "aberto"]);
  for (const [g, u] of [[c, c.unidades[0]], [c, c.unidades[1]], [outro, c.unidades[0]], [daNorte, c.unidades[1]]]) {
    const r = await g.n.post(BASE, pedido(u)); nega(r, 422, "conta-em-verificacao"); assert.equal(r.corpo.message, TEXTO);
    assert.equal(ok(await g.n.post(`${BASE}/previa`, pedido(u))).errors.conta, TEXTO); assert.equal(ok(await g.n.get("/v1/empresa/base")).settings.verificacao, true);
  }
  assert.equal(await M.Missao.count(), 0); ok(await alheia.n.post(BASE, pedido(alheia.unidades[0])), 201); assert.equal(await contaEmVerificacao(c.conta.id), false, "a trava é da empresa, não da pessoa");
});
test("a palavra fraude, a nota e o motivo não saem em nada que a empresa lê", async () => {
  const c = await cena(), antes = enviados.length; await c.marcar("contrato-social", "adulterado"); const lidos = [];
  for (const rota of ["/v1/empresa/base", "/v1/documentos", "/v1/lgpd/copia", "/v1/empresa/encerramento"]) lidos.push(ok(await c.n.get(rota)));
  lidos.push((await c.n.post(BASE, pedido(c.u))).corpo, await M.Evento.findAll({ raw: true }), enviados.slice(antes)); const tudo = JSON.stringify(lidos);
  assert.doesNotMatch(tudo, /fraude|suspeita|adulterad|carimbo/i); assert.match(tudo, /A conta da empresa está em verificação/);
});
test("quem trabalha não é prejudicado: a missão no ar segue inteira, e a empresa ainda paga, cancela e fala com o suporte", async () => {
  const c = await cena({ modo: "saldo" }), [a, b, d] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], nova = (x) => novaMissao({ empresa: c.empresa, unidade: c.u, ...x });
  const [futura, agoraMesmo, feita] = [await nova({ emHoras: 48 }), await nova({ emHoras: -1, horas: 4, pessoas: [[b.conta, "confirmada"]] }), await nova({ emHoras: -10, pessoas: [[d.conta, "finalizada", { entradaEm: new Date(agora() - 10 * 36e5), saidaEm: new Date(agora() - 6 * 36e5) }]] })];
  await c.marcar();
  ok(await a.n.post(`/v1/missoes/${futura.id}/reserva`), 201); ok(await c.n.patch(`${BASE}/${futura.id}`, { notes: "Entrada pelos fundos." }));
  const p = `${BASE}/${agoraMesmo.id}/pessoas/${b.conta.id}`; ok(await c.n.post(`${p}/entrada`)); ok(await c.n.post(`${p}/extra`, { hours: 1 })); ok(await c.n.post(`${p}/saida`));
  ok(await c.n.post(`${BASE}/${feita.id}/pessoas/${d.conta.id}/horas/confirmar`));
  ok(await c.n.post("/v1/empresa/saldo/recargas", { unit: c.u.id, value: 500 }), 201); ok(await c.n.delete(`${BASE}/${futura.id}`));
  const s = await c.n.post("/v1/suporte/pedidos", { tipo: "suporte", assunto: "Outro assunto", texto: "Queria entender a verificação." }); assert.ok(s.status < 300, JSON.stringify(s.corpo));
});
test("mais lugares em missão no ar trava; menos lugares e o recado, não", async () => {
  const c = await cena(), m = await novaMissao({ empresa: c.empresa, unidade: c.u, vagas: 3 }), a = await c.marcar();
  nega(await c.n.patch(`${BASE}/${m.id}`, { seats: 4 }), 422, "conta-em-verificacao"); await m.reload(); assert.equal(m.vagas, 3);
  ok(await c.n.patch(`${BASE}/${m.id}`, { seats: 3, notes: "Mesmo número." })); ok(await c.n.patch(`${BASE}/${m.id}`, { seats: 2 }));
  ok(await responder(c.eq, a, "limpar")); ok(await c.n.patch(`${BASE}/${m.id}`, { seats: 4 }));
});
test("vale a regra de quando foi marcado; com Não, só registra", async () => {
  const c = await cena(), { valores } = await regrasAgora(); const a = await c.marcar(), v = await trocarRegras({ ...valores, FRAUDE_BLOQUEIA_EMPRESA: false });
  nega(await c.n.post(BASE, pedido(c.u)), 422, "conta-em-verificacao"); assert.ok(a.regraVersao < v);
  const d = await cena(), b = await d.marcar(); assert.deepEqual([b.trava, b.regraVersao], [false, v]); ok(await d.n.post(BASE, pedido(d.u)), 201); assert.equal(await M.Evento.count({ where: { empresaId: d.empresa.id } }), 0);
  await trocarRegras({ ...valores, FRAUDE_BLOQUEIA_EMPRESA: true, FRAUDE_BLOQUEIA_CONTA: false }); ok(await d.n.post(BASE, pedido(d.u, { start: 14 })), 201);
  const f = await cena(); assert.equal((await f.marcar()).trava, true, "a regra da pessoa não manda na empresa");
});
test("dois alertas, de Responsáveis diferentes: confirmar mantém, limpar um não solta o outro, e o aviso de fim sai uma vez", async () => {
  const c = await cena(), outro = await novoGestor(c.empresa, "dono"), [a, b] = [await c.marcar(), await marcar(c.eq, outro.conta, "responsavel")], eventos = (titulo) => M.Evento.count({ where: { empresaId: c.empresa.id, titulo } });
  assert.equal(await eventos("A conta da empresa está em verificação"), 1);
  const { itens } = ok(await c.eq.n.get(`/v1/equipe/alertas?situacao=aberto&conta=${c.empresa.id}`)); assert.deepEqual(itens.map((x) => [x.area, x.empresa, x.nome, x.outros, x.solta]), Array(2).fill(["empresa", c.empresa.id, c.empresa.nome, 1, false]));
  assert.equal(ok(await c.eq.n.get(`/v1/equipe/alertas?busca=${encodeURIComponent(c.empresa.nome)}`)).total, 2);
  const ficha = ok(await c.eq.n.get(`/v1/equipe/contas/empresa/${c.empresa.id}`)); assert.deepEqual([ficha.emVerificacao, ficha.alertasAbertos], [true, 2]);
  ok(await responder(c.eq, a, "confirmar")); ok(await responder(c.eq, b, "limpar")); nega(await c.n.post(BASE, pedido(c.u)), 422, "conta-em-verificacao"); assert.equal(await eventos("Verificação concluída"), 0);
  ok(await responder(c.eq, a, "limpar", { aceitar: true })); ok(await c.n.post(BASE, pedido(c.u)), 201); assert.equal(await eventos("Verificação concluída"), 1); assert.equal(await empresaEmVerificacao(c.empresa.id), false);
  assert.deepEqual((await M.Auditoria.findAll({ where: { acao: ["alerta.fraude", "alerta.confirmar", "alerta.limpar"] } })).map((x) => x.alvo), Array(5).fill(c.empresa.id));
});
test("bloqueada e em verificação: vale o texto do bloqueio, e soltar uma não solta a outra", async () => {
  const c = await cena(), a = await c.marcar(), bloqueio = (bloquear) => c.eq.n.post(`/v1/equipe/dinheiro/empresas/${c.empresa.id}/bloqueio`, { bloquear, motivo: "Dados desatualizados." });
  ok(await bloqueio(true)); const r = await c.n.post(BASE, pedido(c.u)); nega(r, 403, "empresa-bloqueada"); assert.match(r.corpo.message, /está bloqueada.*Dados desatualizados/); assert.match(ok(await c.n.post(`${BASE}/previa`, pedido(c.u))).errors.conta, /está bloqueada/);
  ok(await bloqueio(false)); nega(await c.n.post(BASE, pedido(c.u)), 422, "conta-em-verificacao"); ok(await bloqueio(true));
  ok(await responder(c.eq, a, "limpar")); nega(await c.n.post(BASE, pedido(c.u)), 403, "empresa-bloqueada");
  assert.equal((await M.Evento.findOne({ where: { titulo: "Verificação concluída" } })).texto, "A conta da empresa foi conferida.", "não promete publicar");
  const d = await cena(); await d.marcar(); await d.eq.n.post(`/v1/equipe/dinheiro/empresas/${d.empresa.id}/bloqueio`, { bloquear: true, motivo: "Dados desatualizados." }); await d.eq.n.post(`/v1/equipe/dinheiro/empresas/${d.empresa.id}/bloqueio`, { bloquear: false, motivo: "Dados em dia." });
  assert.equal((await M.Evento.findOne({ where: { empresaId: d.empresa.id, titulo: "Conta liberada" } })).texto, TEXTO, "o desbloqueio também não promete");
});
/** Decisão do dono, 25/12/2026: quem enviou não exclui a conta com o alerta sem conclusão. Antes, o gestor saía e o RG ia junto. */
test("quem enviou pede para excluir: a conta fica inativada, os documentos ficam, e a exclusão anda sozinha quando a equipe conclui", async () => {
  const c = await cena({ saldo: false }), outro = await comSenha(await novoGestor(c.empresa, "dono")), a = await marcar(c.eq, outro.conta, "responsavel"), antes = enviados.length;
  assert.deepEqual(ok(await outro.n.get("/v1/conta/excluir")).inativada, { ate: null }); assert.equal((await outro.n.get("/v1/lgpd/copia")).status, 200, "ainda leva a cópia dos dados");
  const saiu = ok(await excluir(outro)); assert.deepEqual(saiu, { situacao: "inativada", ate: null }); assert.doesNotMatch(JSON.stringify([saiu, enviados.slice(antes)]), /fraude|suspeita|carimbo/i); assert.match(JSON.stringify(enviados.slice(antes)), /cópia dos seus dados/);
  assert.equal((await outro.n.get("/v1/empresa/base")).status, 401); const guarda = async () => { await outro.conta.reload(); return [!!outro.conta.excluidaEm, await M.Arquivo.count({ where: { contaId: outro.conta.id } }), await M.Documento.count({ where: { contaId: outro.conta.id } })]; };
  await terminarExclusoes(); assert.deepEqual(await guarda(), [false, 1, 1]); nega(await c.n.post(BASE, pedido(c.u)), 422, "conta-em-verificacao");
  ok(await responder(c.eq, a, "confirmar")); await terminarExclusoes(); assert.deepEqual(await guarda(), [false, 1, 1], "confirmado também fica guardado");
  ok(await responder(c.eq, a, "limpar")); await terminarExclusoes(); assert.deepEqual(await guarda(), [true, 0, 0]);
});
test("o pedido veio antes do alerta, ou a regra não travou a empresa: os documentos também esperam", async () => {
  const c = await cena({ saldo: false }), outro = await comSenha(await novoGestor(c.empresa, "dono")); await outro.conta.update({ situacao: "desativada" }); assert.equal(ok(await excluir(outro)).situacao, "inativada");
  const { valores } = await regrasAgora(); await trocarRegras({ ...valores, FRAUDE_BLOQUEIA_EMPRESA: false }); const a = await marcar(c.eq, outro.conta, "responsavel"); assert.equal(a.trava, false); await outro.conta.update({ situacao: "ativa" });
  await terminarExclusoes(); await outro.conta.reload(); assert.equal(outro.conta.excluidaEm, null); assert.equal(await M.Arquivo.count({ where: { contaId: outro.conta.id } }), 1);
  await assert.rejects(M.sequelize.transaction((t) => esvaziarConta(outro.conta, outro.gestor, "x", t)), /alerta sem conclusão/);
  ok(await responder(c.eq, a, "limpar")); await terminarExclusoes(); await outro.conta.reload(); assert.ok(outro.conta.excluidaEm);
});
test("o autônomo segue igual: com alerta, trave ou não a conta, nada se apaga, e o acesso não promete data", async () => {
  const eq = await novaEquipe(), { valores } = await regrasAgora();
  for (const trava of [false, true]) {
    await trocarRegras({ ...valores, FRAUDE_BLOQUEIA_CONTA: trava }); const p = await comSenha(await novoAutonomo()), a = await marcar(eq, p.conta, "selfie"); assert.equal(a.trava, trava);
    await M.Suspensao.create({ contaId: p.conta.id, motivo: "falta", numero: 1, desde: diaEm(agora()), ate: somarDias(diaEm(agora()), 5), fimEm: new Date(+agora() + 5 * 864e5), dias: 5 }).catch(() => {});
    assert.deepEqual(ok(await excluir(p)), { situacao: "inativada", ate: null }); await terminarExclusoes(); await p.conta.reload(); assert.equal(p.conta.excluidaEm, null); assert.equal(await M.Arquivo.count({ where: { contaId: p.conta.id } }), 1);
    const r = await navegador().post("/v1/acesso/entrar", { email: p.conta.email, senha: SENHA }); assert.match(r.corpo.message ?? "", /em análise/, JSON.stringify(r.corpo)); assert.doesNotMatch(r.corpo.message, /Depois dessa data|fraude|suspeita/i);
  }
});
test("o encerramento espera a equipe, pedido antes ou depois do alerta, e com a regra desligada", async () => {
  for (const [quando, regra] of [["antes", true], ["depois", true], ["depois", false]]) {
    if (!regra) await trocarRegras({ FRAUDE_BLOQUEIA_EMPRESA: false }); const c = await comSenha(await cena({ saldo: false }));
    const pedir = async () => ok(await c.n.post("/v1/empresa/encerramento", { senha: SENHA, confirmacao: "ENCERRAR" })); let a;
    if (quando === "antes") { await M.Fatura.create({ empresaId: c.empresa.id, competencia: "2026-11", vencimento: diaEm(agora()), totalCentavos: 100, taxaCentavos: 0, situacao: "aberta", fechadaEm: agora() }); await pedir(); a = await c.marcar(); await M.Fatura.update({ situacao: "paga" }, { where: { empresaId: c.empresa.id } }); }
    else { a = await c.marcar(); assert.deepEqual((await pedir()).pendencias.map((p) => p.id), ["verificacao"]); }
    const visto = ok(await c.n.get("/v1/empresa/encerramento")); assert.deepEqual([visto.situacao, visto.pendencias.map((p) => p.id)], ["pedido", ["verificacao"]]); assert.doesNotMatch(JSON.stringify(visto), /fraude|suspeita/i);
    await terminarEncerramentos(); await c.empresa.reload(); assert.equal(c.empresa.situacao, "ativa", quando); assert.equal(await M.Arquivo.count({ where: { contaId: c.conta.id } }), 1);
    ok(await responder(c.eq, a, "limpar")); await terminarEncerramentos(); await c.empresa.reload(); assert.equal(c.empresa.situacao, "encerrada"); assert.equal(await M.Alerta.count({ where: { empresaId: c.empresa.id } }), 0);
  }
});
test("pagar a dívida tira o bloqueio, mas o aviso não promete publicar com a verificação aberta", async () => {
  const c = await cena(); await c.marcar(); await c.empresa.update({ situacao: "bloqueada", bloqueioOrigem: "divida", motivo: "Há fatura vencida sem pagamento." });
  assert.equal(await M.sequelize.transaction((t) => liberarSePagou(c.empresa, t)), true); nega(await c.n.post(BASE, pedido(c.u)), 422, "conta-em-verificacao");
  assert.equal((await M.Evento.findOne({ where: { empresaId: c.empresa.id, titulo: "Conta liberada" } })).texto, TEXTO);
});
