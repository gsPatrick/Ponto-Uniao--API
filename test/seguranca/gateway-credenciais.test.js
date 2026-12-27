/** As credenciais da Efí: só o dono mexe, entram cifradas e nunca mais aparecem inteiras. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { cuidarDasCredenciais } from "../../src/features/gateway/credenciais-prazo.service.js";
import { abrirCredencial, testar } from "../../src/features/gateway/credenciais.service.js";
import { chaveDaConta } from "../../src/features/gateway/gateway.schema.js";
import { enviados } from "../../src/providers/email/index.js";
import { decifrarTexto, guardarSenha } from "../../src/utils/cripto.js";
import { CHAVE, CLIENTE, SENHA_P12, certificados, subirEfi } from "../apoio/efi-falsa.js";
import { SENHA, descer, limpar, modelos as M, novaEquipe, subir } from "../apoio/index.js";
import { sequelize } from "../../src/models/index.js";
import { adiantar } from "../../src/utils/relogio.js";

const DIA = 864e5, URL = "/v1/equipe/gateway", MOTIVO = "Motivo escrito para o teste.";
let certs, f, dono, n, hash;
before(async () => { await subir(); hash = await guardarSenha(SENHA); certs = certificados(); f = await subirEfi(certs); });
after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); f.defeito = null; ({ conta: dono, n } = await comSenha()); });
async function comSenha() { const e = await novaEquipe({ dono: true }); await e.conta.update({ senhaHash: hash }); return e; }
const corpo = (extra) => ({ senha: SENHA, ambiente: "teste", ...CLIENTE, certificado: certs.p12, chavePix: CHAVE, reserva: 50, ...extra });
const gravar = async (extra) => { const r = await n.post(`${URL}/credenciais`, corpo(extra)); assert.equal(r.status, 201, JSON.stringify(r.corpo)); return r.corpo; };
const conferir = (id, opcoes = f.opcoes) => testar(dono, id, { ciente: true }, "", opcoes);
const ativar = (id, extra) => n.post(`${URL}/credenciais/${id}/ativar`, { senha: SENHA, ...extra });
const valendo = async (extra) => { const c = await gravar(extra); await conferir(c.id); const r = await ativar(c.id, { outraConta: true }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return c; };
const SEGREDOS = () => [CLIENTE.clientId, CLIENTE.clientSecret, certs.p12.slice(0, 60), certs.p12ComSenha.slice(0, 60), SENHA_P12, CHAVE];

test("grava cifrado: resposta, leitura, auditoria, e-mail e cópia do banco não têm nenhum valor inteiro", async () => {
  const c = await gravar({ certificado: certs.p12ComSenha, senhaCertificado: SENHA_P12 }), linha = await M.CredencialGateway.scope("comValores").findByPk(c.id);
  assert.equal(c.situacao, "rascunho"); assert.equal(c.clientSecret, "•••2222"); assert.equal(c.reserva, 50); assert.equal(c.certificado.vencido, false);
  assert.equal(JSON.parse(decifrarTexto(linha.valoresCifrados)).clientSecret, CLIENTE.clientSecret);
  const [copia] = await sequelize.query("SELECT row_to_json(c)::text AS tudo, encode(valores_cifrados, 'escape') AS cru FROM credenciais_gateway c");
  const tudo = [c, (await n.get(URL)).corpo, await M.Auditoria.findAll(), enviados, copia, await M.CredencialGateway.findAll()].map((x) => JSON.stringify(x)).join("\n");
  for (const s of SEGREDOS()) assert(!tudo.includes(s), s.slice(0, 20)); assert(!tudo.includes("segredoDoAviso"));
  const log = await M.Auditoria.findOne({ where: { acao: "gateway.gravar" } }); assert.equal(log.contaId, dono.id); assert(log.detalhe.campos.includes("clientSecret"));
  assert(enviados.some((e) => JSON.stringify(e).includes("credencial da Efí")));
});
test("sem a senha certa nada muda, em nenhuma das ações", async () => {
  const c = await gravar(); await conferir(c.id);
  for (const [m, u, b] of [["post", "/credenciais", corpo()], ["post", `/credenciais/${c.id}/ativar`, {}], ["post", `/credenciais/${c.id}/desligar`, { motivo: MOTIVO }], ["put", `/credenciais/${c.id}/reserva`, { reserva: 1 }]]) {
    const r = await n[m](URL + u, { ...b, senha: "errada-demais" }); assert.deepEqual([r.status, r.corpo.error], [422, "senha-incorreta"], u); assert.equal((await n[m](URL + u, { ...b, senha: undefined })).status, 400, u);
  }
  assert.equal(await M.CredencialGateway.count(), 1); assert.equal((await M.CredencialGateway.findByPk(c.id)).situacao, "rascunho");
});
test("certificado e campos: cada erro diz o que corrigir, e nada é gravado", async () => {
  const falha = async (extra, texto) => { const r = await n.post(`${URL}/credenciais`, corpo(extra)); assert(r.status >= 400 && r.status < 500, JSON.stringify(r.corpo)); assert.match(r.corpo.message, texto); for (const s of SEGREDOS()) assert(!JSON.stringify(r.corpo).includes(s)); };
  await falha({ certificado: certs.p12ComSenha }, /tem senha/); await falha({ certificado: certs.p12ComSenha, senhaCertificado: "outra" }, /não confere/); await falha({ certificado: Buffer.from("isto não é um certificado").toString("base64") }, /Não deu para abrir/);
  await falha({ certificado: "não é base64" }, /\.p12/); await falha({ clientSecret: "com espaço no meio" }, /espaço/); await falha({ chavePix: "123" }, /chave Pix/); await falha({ reserva: -1 }, /negativa/); await falha({ ambiente: undefined }, /teste ou produção/); await falha({ clientId: undefined }, /Preencha/);
  adiantar(366 * DIA); const { n: depois } = await comSenha(), r = await depois.post(`${URL}/credenciais`, corpo()); assert.match(r.corpo.message, /já venceu/); assert.equal(await M.CredencialGateway.count(), 0);
});
test("a chave da conta sai no formato do Pix", () => {
  for (const [v, certo] of [["11.222.333/0001-81", "11222333000181"], ["529.982.247-25", "52998224725"], ["52998224725", "52998224725"], ["+5552998224725", "+5552998224725"], ["11987654321", "+5511987654321"], ["+55 (11) 98765-4321", "+5511987654321"], [CHAVE, CHAVE], ["Caixa@Exemplo.com", "caixa@exemplo.com"], ["abc", null], ["", null]]) assert.equal(chaveDaConta(v), certo, v);
});
test("só vale depois de um teste que deu certo, e recente. Valer não liga o automático", async () => {
  const c = await gravar(); assert.equal((await ativar(c.id)).corpo.error, "sem-teste");
  f.defeito = () => "cair-antes"; assert.equal((await conferir(c.id)).teste.ok, false); assert.equal((await ativar(c.id)).corpo.error, "sem-teste");
  f.defeito = null; const t = await conferir(c.id); assert.equal(t.teste.ok, true, JSON.stringify(t.teste)); assert.equal(f.debitos.length, 0);
  await M.CredencialGateway.update({ testadaEm: new Date(Date.now() - 25 * 36e5) }, { where: { id: c.id } }); assert.equal((await ativar(c.id)).corpo.error, "sem-teste");
  await conferir(c.id); assert.equal((await ativar(c.id)).corpo.situacao, "ativa"); assert.equal((await ativar(c.id)).status, 200);
  assert.equal(await M.Auditoria.count({ where: { acao: "gateway.ativar" } }), 1); const ver = (await n.get(URL)).corpo; assert.equal(ver.automatico, false); assert.equal(ver.falta.length, 3, "avisos, comissão e pareceres"); assert(!/credencial|certificado|Testar/.test(ver.falta.join()));
});
test("a rota de teste nunca chega à Efí de verdade nos testes, e o erro não conta nada", async () => {
  const c = await gravar(), r = await n.post(`${URL}/credenciais/${c.id}/testar`, { ciente: true }); assert.equal(r.status, 500); for (const s of SEGREDOS()) assert(!JSON.stringify(r.corpo).includes(s));
});
test("antes do teste, o dono lê sobre o código de R$ 0,01: sem confirmar, a Efí nem é chamada", async () => {
  const c = await gravar(), antes = f.pedidos.length; assert.match((await n.get(URL)).corpo.aoTestar, /R\$ 0,01.*histórico da Efí/);
  for (const corpo of [undefined, {}, { ciente: false }]) { const r = await n.post(`${URL}/credenciais/${c.id}/testar`, corpo); assert.deepEqual([r.status, r.corpo.error], [409, "confirme-o-teste"]); assert.match(r.corpo.message, /R\$ 0,01.*cancela.*histórico da Efí/); }
  await assert.rejects(testar(dono, c.id, {}, "", f.opcoes), (e) => e.code === "confirme-o-teste"); assert.equal(f.pedidos.length, antes); assert.equal((await M.CredencialGateway.findByPk(c.id)).testadaEm, null);
});
test("credencial de produção não vale fora da produção", async () => {
  const c = await gravar({ ambiente: "producao" }); await M.CredencialGateway.update({ testadaEm: new Date(), testeOk: true }, { where: { id: c.id } }); assert.equal((await ativar(c.id)).corpo.error, "ambiente");
});
test("trocar só o certificado: o resto vem da outra, e a de antes segue lendo avisos por 30 dias", async () => {
  const um = await valendo(), dois = await gravar({ base: um.id, ambiente: undefined, clientId: undefined, clientSecret: undefined, chavePix: undefined, reserva: undefined, certificado: certs.p12ComSenha, senhaCertificado: SENHA_P12 });
  assert.equal(dois.reserva, 50); const v = await abrirCredencial(dois.id); assert.equal(v.clientSecret, CLIENTE.clientSecret); assert.equal(v.chavePix, CHAVE);
  await conferir(dois.id); assert.equal((await ativar(dois.id)).status, 200); const antiga = await M.CredencialGateway.findByPk(um.id); assert.equal(antiga.situacao, "antiga"); assert((await abrirCredencial(um.id)).segredoDoAviso);
  await cuidarDasCredenciais(); assert.equal((await antiga.reload()).situacao, "antiga"); adiantar(31 * DIA); await cuidarDasCredenciais();
  const fim = await M.CredencialGateway.scope("comValores").findByPk(um.id); assert.deepEqual([fim.situacao, fim.valoresCifrados], ["desligada", null]); assert.equal((await M.CredencialGateway.findByPk(dois.id)).situacao, "ativa");
});
test("outra conta pede confirmação", async () => {
  await valendo(); const c = await gravar({ chavePix: "caixa@exemplo.com" }); await M.CredencialGateway.update({ testadaEm: new Date(), testeOk: true }, { where: { id: c.id } });
  assert.deepEqual([(await ativar(c.id)).corpo.error, (await ativar(c.id, { outraConta: true })).corpo.situacao], ["outra-conta", "ativa"]);
});
test("duas credenciais ativadas juntas: uma só vale", async () => {
  const [a, b] = [await gravar(), await gravar()]; await conferir(a.id); await conferir(b.id); const rs = await Promise.all([ativar(a.id), ativar(b.id)]); assert(rs.every((r) => r.status === 200), JSON.stringify(rs.map((r) => r.corpo)));
  assert.equal(await M.CredencialGateway.count({ where: { situacao: "ativa" } }), 1); assert.equal(await M.CredencialGateway.count({ where: { situacao: "antiga" } }), 1);
});
test("desligar apaga os valores na hora, não volta, e o banco não deixa mudar nem apagar", async () => {
  const c = await valendo(), u = `${URL}/credenciais/${c.id}`;
  for (const sql of ["UPDATE credenciais_gateway SET valores_cifrados = '\\x00'", "UPDATE credenciais_gateway SET conta_indice = 'x'", "DELETE FROM credenciais_gateway"]) await assert.rejects(sequelize.query(sql), /credencial não/);
  assert.equal((await n.put(`${u}/reserva`, { senha: SENHA, reserva: 80.5 })).corpo.reserva, 80.5); const r = await n.post(`${u}/desligar`, { senha: SENHA, motivo: MOTIVO }); assert.equal(r.corpo.situacao, "desligada");
  assert.equal((await M.CredencialGateway.scope("comValores").findByPk(c.id)).valoresCifrados, null); assert.equal((await ativar(c.id)).corpo.error, "desligada"); assert.equal((await n.put(`${u}/reserva`, { senha: SENHA, reserva: 1 })).corpo.error, "desligada");
  await assert.rejects(abrirCredencial(c.id), (e) => e.code === "desligada"); await assert.rejects(sequelize.query("UPDATE credenciais_gateway SET situacao = 'rascunho', valores_cifrados = '\\x00'"), /não volta/);
});
test("certificado perto de vencer: um e-mail por fase, mesmo com três cópias da tarefa", async () => {
  const c = await valendo(), avisos = () => enviados.filter((e) => /certificado da Efí/.test(JSON.stringify(e))).length; await cuidarDasCredenciais(); assert.equal(avisos(), 0);
  adiantar(336 * DIA); await Promise.all([cuidarDasCredenciais(), cuidarDasCredenciais(), cuidarDasCredenciais()]); assert.equal(avisos(), 1);
  adiantar(1 * DIA); await cuidarDasCredenciais(); assert.equal(avisos(), 1); adiantar(22 * DIA); await cuidarDasCredenciais(); assert.equal(avisos(), 2);
  adiantar(10 * DIA); await cuidarDasCredenciais(); await cuidarDasCredenciais(); assert.equal(avisos(), 3); assert.equal((await M.CredencialGateway.findByPk(c.id)).avisadoDias, 0);
});

test("por etapas, como a tela: dados, depois certificado. Incompleta não testa nem vale", async () => {
  const { senha, ambiente, certificado, chavePix, reserva, ...dados } = corpo(), so = (b) => n.post(`${URL}/credenciais`, { senha, parcial: true, ...b });
  assert.equal((await so({ ambiente })).corpo.error, "falta", "vazia não é rascunho");
  const a = await so({ ambiente, ...dados, chavePix, reserva }); assert.equal(a.status, 201, JSON.stringify(a.corpo)); assert.deepEqual([a.corpo.completa, a.corpo.certificado, a.corpo.clientId], [false, null, "•••1111"]);
  for (const x of ["testar", "ativar"]) { const r = await n.post(`${URL}/credenciais/${a.corpo.id}/${x}`, x === "testar" ? { ciente: true } : { senha }); assert.deepEqual([r.status, r.corpo.error], [422, "falta"], x); }
  await assert.rejects(M.CredencialGateway.update({ situacao: "ativa" }, { where: { id: a.corpo.id } }), "o banco também não deixa valer sem certificado");
  const b = await so({ base: a.corpo.id, certificado }); assert.equal(b.status, 201, JSON.stringify(b.corpo)); assert.deepEqual([b.corpo.completa, b.corpo.reserva, b.corpo.certificado.vencido], [true, 50, false]);
  assert.equal((await conferir(b.corpo.id)).teste.ok, true); assert.equal((await ativar(b.corpo.id)).corpo.situacao, "ativa");
  const ver = (await n.get(URL)).corpo; assert.deepEqual(ver.itens.map((i) => i.id), ["avisos", "comissao", "parecer"]); assert.deepEqual(ver.itens.map((i) => i.texto), ver.falta);
});
test("começar pelo certificado também serve", async () => {
  const { certificado, ambiente, senha, ...resto } = corpo(), a = await n.post(`${URL}/credenciais`, { senha, ambiente, certificado, parcial: true }); assert.equal(a.status, 201, JSON.stringify(a.corpo)); assert.equal(a.corpo.completa, false);
  const b = await n.post(`${URL}/credenciais`, { senha, base: a.corpo.id, parcial: true, ...resto }); assert.equal(b.corpo.completa, true); assert.equal((await conferir(b.corpo.id)).teste.ok, true);
});
