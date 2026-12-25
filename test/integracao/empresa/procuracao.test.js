/** Quem abriu a conta com procuração só publica e só aumenta lugares com ela aprovada. Sócio e convidado, nunca travados por isto. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { concluirCadastro } from "../../../src/features/cadastro/cadastro-concluir.service.js";
import { regrasAgora } from "../../../src/features/regras/regras.service.js";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, SENHA, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const BASE = "/v1/empresa/missoes", P = "procuracao";
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const pedido = (u, extra = {}) => ({ roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 3)], start: 8, hours: 1, seats: 2, ...extra });
const arquivo = (conta, papel) => M.Arquivo.create({ contaId: conta.id, papel, mime: "image/jpeg", tamanho: 9, situacao: "pronto" });
/** `cadastro`: a procuração enviada no cadastro, que a equipe aprovou junto. */
async function cena({ cadastro = true } = {}) {
  const e = await novaEmpresa(), eq = await novaEquipe(), u = e.unidades[0]; await e.gestor.update({ vinculo: "procurador" }); if (cadastro) await arquivo(e.conta, P);
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 1e8, texto: "Pix", chave: `s:${u.id}` }, t)); let hora = 5;
  const publicar = (quem = e) => quem.n.post(BASE, pedido(u, { start: ++hora })), decidir = async (corpo) => ok(await eq.n.post(`/v1/equipe/documentos/${(await M.Documento.findOne({ where: { tipo: P, situacao: "analise" } })).id}/decisao`, corpo));
  const analise = async (conta = e.conta) => { const a = await arquivo(conta, `doc:${P}`), d = await M.Documento.findOne({ where: { contaId: conta.id, tipo: P } }), x = { situacao: "analise", arquivoId: a.id, enviadoEm: agora(), anteriores: [] }; return d ? d.update(x) : M.Documento.create({ contaId: conta.id, tipo: P, pedido: false, motivo: "", ...x }); };
  /** Publicar, prévia, mais lugares e a base dizem a mesma coisa. */
  const travado = async (estado, texto, quem = e) => {
    const r = await publicar(quem); assert.deepEqual([r.status, r.corpo.error, r.corpo.estado, r.corpo.doc], [422, "sem-procuracao", estado, P], JSON.stringify(r.corpo)); assert.match(r.corpo.message, texto); assert.doesNotMatch(r.corpo.message, /fraude|suspeita/i);
    assert.equal(ok(await quem.n.post(`${BASE}/previa`, pedido(u))).errors.conta, r.corpo.message); assert.deepEqual(ok(await quem.n.get("/v1/empresa/base")).settings.semProcuracao, { estado, texto: r.corpo.message });
    const m = await novaMissao({ empresa: e.empresa, unidade: u }); assert.equal((await quem.n.patch(`${BASE}/${m.id}`, { seats: 3 })).corpo.error, "sem-procuracao"); ok(await quem.n.patch(`${BASE}/${m.id}`, { seats: 1, notes: "Portão 2." }));
  };
  const livre = async (quem = e) => { ok(await publicar(quem), 201); assert.equal(ok(await quem.n.get("/v1/empresa/base")).settings.semProcuracao, null); assert.equal(ok(await quem.n.post(`${BASE}/previa`, pedido(u))).errors.conta, undefined); };
  return { ...e, eq, u, publicar, decidir, analise, travado, livre };
}

test("aprovada no cadastro vale; faltando, em análise, pedida de novo e recusada, não; aprovada de novo, volta", async () => {
  const c = await cena(); await c.livre(); await c.analise(); await c.travado("analise", /está em análise/);
  await c.decidir({ decisao: "recusar", recusa: "ilegivel" }); await c.travado("falta", /envie a procuração em Documentos/);
  await c.analise(); await c.decidir({ decisao: "aprovar" }); await c.livre();
  ok(await c.eq.n.post(`/v1/equipe/contas/${c.conta.id}/documentos`, { documento: P, motivo: "A que temos venceu." })); await c.travado("falta", /envie a procuração/);
  const d = await cena({ cadastro: false }); await d.travado("falta", /envie a procuração/);
});
test("suspeita na procuração: a verificação fala mais alto, e com a regra dela em Não, manda para o suporte", async () => {
  const c = await cena(), nota = "A assinatura não bate com o contrato."; await c.analise(); await c.decidir({ decisao: "recusar", recusa: "suspeita", nota }); assert.equal((await c.publicar()).corpo.error, "conta-em-verificacao");
  const a = await M.Alerta.findOne(); ok(await c.eq.n.post(`/v1/equipe/alertas/${a.id}/decisao`, { decisao: "limpar", nota })); await c.travado("falta", /envie a procuração/);
  assert.equal((await M.Evento.findOne({ where: { titulo: "Verificação concluída" } })).texto, "A conta da empresa foi conferida.", "não promete publicar");
  const { valores } = await regrasAgora(); await trocarRegras({ ...valores, FRAUDE_BLOQUEIA_EMPRESA: false }); const d = await cena(); await d.analise(); await d.decidir({ decisao: "recusar", recusa: "suspeita", nota }); await d.travado("suporte", /Fale com o suporte/);
});
const contrato = (c) => arquivo(c.conta, "contrato");
test("com sócio validado, só o procurador espera: sócio, convidado de qualquer papel e quem a equipe não sabe publicam", async () => {
  const c = await cena({ cadastro: false }), outros = [await novoGestor(c.empresa, "dono"), await novoGestor(c.empresa, "gerente"), await novoGestor(c.empresa, "dono"), await novoGestor(c.empresa, "dono")]; await contrato(c);
  await outros[2].gestor.update({ vinculo: "socio" }); await outros[3].gestor.update({ vinculo: "" }); for (const o of outros) await c.livre(o); await c.travado("falta", /envie/);
  await c.gestor.update({ papel: "gerente" }); await c.travado("falta", /Peça ao Responsável/);
});
/** Decisão do dono, 25/12/2026: senão o procurador convidava alguém, ou o próprio segundo e-mail, e publicava. */
test("empresa só com procurador: convidados de antes e de depois também esperam, e a equipe ao aprovar libera todos", async () => {
  const c = await cena({ cadastro: false }), dono = await novoGestor(c.empresa, "dono"), gerente = await novoGestor(c.empresa, "gerente"), semVinculo = await novoGestor(c.empresa, "gerente"); await semVinculo.gestor.update({ vinculo: "" }); await contrato(c);
  const { link } = ok(await c.n.post("/v1/empresa/gestores", { nome: "Rui Prado", email: "segundo-email@exemplo.com", papel: "gerente", unidade: "" }), 201), n = navegador(), aceito = await n.post(`/v1/convites/${new URL(link).searchParams.get("g")}/aceitar`, { nome: "Rui Prado", senha: SENHA, aceite: VERSAO_LEGAL }); assert.ok(aceito.status < 300, JSON.stringify(aceito.corpo)); const novo = { n, conta: await M.Conta.findOne({ where: { email: "segundo-email@exemplo.com" } }) };
  await c.travado("falta", /a empresa precisa enviar a procuração em Documentos/, dono); for (const q of [gerente, novo]) await c.travado("falta", /a empresa precisa enviar a procuração\. Peça ao Responsável/, q); await c.livre(semVinculo);
  ok(await c.n.patch(`/v1/empresa/gestores/${gerente.gestor.id}`, { papel: "dono" })); await c.travado("falta", /precisa enviar/, gerente); ok(await c.n.patch(`/v1/empresa/gestores/${dono.gestor.id}`, { papel: "gerente" })); await c.travado("falta", /Peça ao Responsável/, dono);
  await c.analise(); await c.travado("analise", /está em análise/, novo); await c.decidir({ decisao: "aprovar" }); for (const q of [c, dono, gerente, novo]) await c.livre(q);
});
test("o procurador que sai não solta os convidados; o sócio solta, só com o contrato aprovado e enquanto está na empresa", async () => {
  const c = await cena({ cadastro: false }), convidado = await novoGestor(c.empresa, "dono"), socio = await novoGestor(c.empresa, "dono"); await convidado.conta.update({ senhaHash: await guardarSenha(SENHA) });
  ok(await convidado.n.delete(`/v1/empresa/gestores/${c.gestor.id}`, { senha: SENHA }), 204); await c.travado("falta", /precisa enviar/, convidado);
  const motivo = "Consta como sócio no contrato."; ok(await c.eq.n.put(`/v1/equipe/gestores/${socio.gestor.id}/vinculo`, { vinculo: "socio", motivo })); await c.travado("falta", /precisa enviar/, convidado); await c.livre(socio);
  await arquivo(convidado.conta, "contrato"); await c.livre(convidado); ok(await c.eq.n.post(`/v1/equipe/contas/${convidado.conta.id}/documentos`, { documento: "contrato-social", motivo: "A versão é antiga." })); await c.travado("falta", /precisa enviar/, convidado);
  await M.Documento.destroy({ where: { tipo: "contrato-social" } }); await c.livre(convidado); ok(await convidado.n.delete(`/v1/empresa/gestores/${socio.gestor.id}`, { senha: SENHA }), 204); await c.travado("falta", /precisa enviar/, convidado);
  await socio.gestor.update({ removidoEm: null }); await socio.conta.update({ exclusaoPedidaEm: agora() }); await c.travado("falta", /precisa enviar/, convidado);
});
test("empresa aberta por sócio: se ele sai, os convidados continuam publicando", async () => {
  const c = await cena({ cadastro: false }), convidado = await novoGestor(c.empresa, "dono"); await c.gestor.update({ vinculo: "socio", removidoEm: agora() }); await c.livre(convidado);
});
test("o que já existe continua: presença, horas, recarga, cancelamento e suporte", async () => {
  const c = await cena({ cadastro: false }), [a, b, d] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], nova = (x) => novaMissao({ empresa: c.empresa, unidade: c.u, ...x });
  const futura = await nova({ emHoras: 48 }), agoraMesmo = await nova({ emHoras: -1, pessoas: [[b.conta, "confirmada"]] }), feita = await nova({ emHoras: -10, pessoas: [[d.conta, "finalizada", { entradaEm: new Date(agora() - 10 * 36e5), saidaEm: new Date(agora() - 6 * 36e5) }]] });
  ok(await a.n.post(`/v1/missoes/${futura.id}/reserva`), 201); ok(await c.n.post(`${BASE}/${agoraMesmo.id}/pessoas/${b.conta.id}/entrada`)); ok(await c.n.post(`${BASE}/${feita.id}/pessoas/${d.conta.id}/horas/confirmar`));
  ok(await c.n.post("/v1/empresa/saldo/recargas", { unit: c.u.id, value: 500 }), 201); ok(await c.n.delete(`${BASE}/${futura.id}`)); assert.ok((await c.n.post("/v1/suporte/pedidos", { tipo: "suporte", assunto: "Outro assunto", texto: "Como envio a procuração?" })).status < 300);
});
test("a regra em Não libera na hora, e de volta em Sim trava; só a equipe vê", async () => {
  const c = await cena({ cadastro: false }), { valores } = await regrasAgora(); await c.travado("falta", /envie/); const r = ok(await c.eq.n.get("/v1/equipe/regras")).regras.find((x) => x.regra === "PROCURADOR_PRECISA_PROCURACAO"); assert.deepEqual([r.valor, r.opcoes, r.publico], [true, [true, false], []]);
  await trocarRegras({ ...valores, PROCURADOR_PRECISA_PROCURACAO: false }); await c.livre(); await trocarRegras({ ...valores, PROCURADOR_PRECISA_PROCURACAO: true }); await c.travado("falta", /envie/);
  assert.doesNotMatch(JSON.stringify(ok(await c.n.get("/v1/regras"))), /PROCURADOR_PRECISA/);
});
/** Sem isto, o procurador tirava o papel de quem enviou a procuração recusada, e a do cadastro voltava a valer. */
test("mudar o papel de outro Responsável, ou o vínculo pela própria empresa, não destrava", async () => {
  const c = await cena(), outro = await novoGestor(c.empresa, "dono"); await c.livre(); await c.analise(outro.conta); await c.decidir({ decisao: "recusar", recusa: "ilegivel" }); await c.travado("falta", /envie/);
  ok(await c.n.patch(`/v1/empresa/gestores/${outro.gestor.id}`, { papel: "gerente" })); await c.travado("falta", /envie/);
  const r = await c.n.patch(`/v1/empresa/gestores/${c.gestor.id}`, { nome: "Rui Prado", vinculo: "socio" }); assert.equal(r.status, 400); await c.gestor.reload(); assert.equal(c.gestor.vinculo, "procurador");
});
test("a conclusão do cadastro guarda o vínculo de quem abriu, e os convidados não dependem dele", async () => {
  for (const vinculo of ["procurador", "socio"]) {
    const conta = await M.Conta.create({ tipo: "gestor", email: `${vinculo}@exemplo.com`, senhaHash: "x", emailConfirmadoEm: agora() });
    await M.Cadastro.create({ contaId: conta.id, tipo: "empresa", status: "aprovado", cnpj: vinculo === "socio" ? "11222333000181" : "11444777000161", dados: { nome: "Mercado Modelo", telefone: "1130000000", segmento: "mercado", respNome: "Sônia Prates", respCpf: "529.982.247-25", respCelular: "11900000000", vinculo, unidade: "Centro", rua: "Rua A", numero: "1", bairro: "Sé", cidade: "São Paulo", uf: "SP", cep: "01001000", gestores: [{ nome: "Rui", email: `rui-${vinculo}@exemplo.com`, papel: "gerente" }] } });
    await concluirCadastro(conta); const g = await M.Gestor.findOne({ where: { contaId: conta.id } }), rui = await M.Gestor.findOne({ where: { email: `rui-${vinculo}@exemplo.com` } }); assert.deepEqual([g.vinculo, rui.vinculo], [vinculo, "convidado"]);
  }
});
test("a equipe vê quem falta identificar, muda o vínculo com motivo, e a pessoa recebe o que fazer", async () => {
  const c = await cena({ cadastro: false }); await c.gestor.update({ vinculo: "" }); await c.empresa.update({ procuracao: true }); const url = `/v1/equipe/gestores/${c.gestor.id}/vinculo`, motivo = "Confirmado por telefone com o sócio.";
  const { itens, total } = ok(await c.eq.n.get("/v1/equipe/vinculos")); assert.deepEqual([total, itens[0].id, itens[0].empresa.nome, itens[0].procurador, itens[0].procuracao], [1, c.gestor.id, c.empresa.nome, true, "falta"]); assert.equal(ok(await c.eq.n.get("/v1/equipe/filas")).filas.vinculos.quantos, 1);
  await c.livre(); assert.equal((await c.eq.n.put(url, { vinculo: "procurador", motivo: "x" })).status, 400);
  assert.deepEqual(ok(await c.eq.n.put(url, { vinculo: "procurador", motivo })), { id: c.gestor.id, vinculo: "procurador", empresa: c.empresa.id, publica: false, procuracao: "falta" }); await c.travado("falta", /envie/);
  assert.match((await M.Evento.findOne({ where: { contaId: c.conta.id, titulo: "Precisamos da procuração" } })).texto, /Documentos/); assert.equal((await c.eq.n.put(url, { vinculo: "procurador", motivo })).corpo.error, "ja-esta");
  const log = await M.Auditoria.findOne({ where: { acao: "empresa.vinculo" } }); assert.deepEqual([log.contaId, log.alvo, log.detalhe], [c.eq.conta.id, c.empresa.id, { gestor: c.gestor.id, de: "", para: "procurador", motivo }]);
  ok(await c.eq.n.put(url, { vinculo: "socio", motivo })); await c.livre(); assert.equal(ok(await c.eq.n.get("/v1/equipe/vinculos")).total, 0);
});
