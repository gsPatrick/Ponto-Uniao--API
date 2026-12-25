/** O limite da Efí no meio do repasse: o que saiu fica, o resto espera inteiro, e ninguém recebe duas vezes nem perde o lugar. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { fecharRepasses } from "../../../src/features/ganhos/repasse-semanal.service.js";
import { conferirPendentes } from "../../../src/features/pagamentos/conferir.service.js";
import { continuarSaida, verSaida } from "../../../src/features/pagamentos/saida.service.js";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { idEnvioDe } from "../../../src/providers/pagamentos/efi/ids.js";
import { proximoRepasse } from "../../../src/utils/calendario.js";
import { cifrarTexto, guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, instante } from "../../../src/utils/tempo.js";
import { ligar, subirGateway, zerarGateway } from "../../apoio/gateway.js";
import { SENHA, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

let f, credencial, l, hash; const MIN = 6e4, LIMITE = { status: 422, nome: "algum_limite" };
before(async () => { await subir(); hash = await guardarSenha(SENHA); f = await subirGateway(); }); after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); credencial = await zerarGateway(f); await ligar(); f.saldo = "100000.00"; l = await novaEmpresa(); });
async function trabalhou(a, extra) {
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -30, pagaAntes: true, modo: "automatico", pessoas: [[a.conta, "presente"]], ...extra });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: l.conta.id, acao: "horas" }, t)); return m;
}
const gente = async (n) => { const g = []; for (let i = 0; i < n; i++) { const a = await novoAutonomo(); a.m = await trabalhou(a); g.push(a); } return g; };
const irAoRepasse = () => adiantar(instante(proximoRepasse(diaEm(agora())), 12 * 60) - agora());
const repassar = async () => { irAoRepasse(); return fecharRepasses(); };
/** Aceita até `n` envios. Depois recusa tudo, sem dizer por quê. */
const comLimite = (n) => { f.resultado = () => (f.debitos.length < n ? "REALIZADO" : LIMITE); };
const envios = () => f.pedidos.filter((p) => p.startsWith("PUT /v3")).length, conta = (onde) => M.Repasse.count({ where: onde }), dosDonos = () => enviados.filter((e) => /pararam/.test(JSON.stringify(e)));
const dono = async () => { const e = await novaEquipe({ dono: true }); await e.conta.update({ senhaHash: hash }); return e; };
const semEmDobro = () => assert.equal(new Set(f.debitos.map((d) => d.envio)).size, f.debitos.length);

test("doze pessoas, e o limite acaba na quinta: cinco pagas, sete esperam, os outros nem chamam a Efí, e cada dono recebe um e-mail", async () => {
  await dono(); await dono(); await gente(12); comLimite(5); await repassar(); adiantar(3 * MIN); await conferirPendentes();
  assert.equal(await conta({ situacao: "pago" }), 5); assert.equal(await conta({ situacao: "enviando" }), 7); assert.equal(await conta({ situacao: "falhou" }), 0); assert.equal(envios(), 7, "cinco aceitos e dois recusados"); assert.equal(await M.Repasse.sum("centavos"), 12 * 8000); assert.equal(await M.Ganho.count({ where: { repasseId: null } }), 0);
  for (let i = 0; i < 10; i++) { adiantar(MIN); await continuarSaida(); await conferirPendentes(); await fecharRepasses(); } assert.equal(envios(), 7, "parada, ninguém insiste"); assert.equal(dosDonos().length, 2); assert.match(JSON.stringify(dosDonos()[0]), /Saíram hoje: 5\. Esperam: 7/);
  adiantar(50 * MIN); await Promise.all([continuarSaida(), continuarSaida(), continuarSaida()]); assert.equal(envios(), 8, "na hora marcada, um Pix só"); assert.equal(dosDonos().length, 2);
  const ids = (await M.Repasse.findAll({ where: { situacao: "enviando" } })).map((r) => r.idExterno).sort(); f.resultado = () => "REALIZADO"; adiantar(61 * MIN); await continuarSaida(); adiantar(61 * MIN); await continuarSaida(); await conferirPendentes();
  assert.equal(await conta({ situacao: "pago" }), 12); assert.equal(f.debitos.length, 12); semEmDobro(); assert.equal(await conta({ idExterno: ids }), 7, "o mesmo id"); assert.equal((await verSaida()).parada, false);
});
test("uma pessoa só recusada, no meio: os outros saem, e ela tenta de novo depois", async () => {
  const g = await gente(5), cpf = "11144477735"; await g[2].autonomo.update({ pixCifrado: cifrarTexto(cpf) }); f.resultado = (b) => (b.favorecido.chave === cpf ? LIMITE : "REALIZADO"); await repassar(); adiantar(3 * MIN); await conferirPendentes();
  assert.equal(await conta({ situacao: "pago" }), 4); assert.equal((await verSaida()).parada, false); assert.equal(await conta({ esperaMotivo: "recusa" }), 1); const antes = envios(); adiantar(10 * MIN); await continuarSaida(); assert.equal(envios(), antes);
  f.resultado = () => "REALIZADO"; adiantar(60 * MIN); await continuarSaida(); adiantar(3 * MIN); await conferirPendentes(); assert.equal(await conta({ situacao: "pago" }), 5); semEmDobro();
});
test("quem está com problema não segura a fila: a tentativa seguinte vai com outra pessoa", async () => {
  const g = await gente(4); comLimite(0); await repassar(); assert.equal((await verSaida()).parada, true); const ruins = (await M.Repasse.findAll({ where: { esperaMotivo: "recusa" } })).map((r) => r.contaId); assert.equal(ruins.length, 2);
  for (const a of g.filter((x) => ruins.includes(x.conta.id))) await a.autonomo.update({ pixCifrado: cifrarTexto("11144477735") }); f.resultado = (b) => (b.favorecido.chave === "11144477735" ? LIMITE : "REALIZADO"); adiantar(61 * MIN); await continuarSaida(); assert.equal(f.debitos.length, 2);
});
test("403 da Efí para na hora; muitas chamadas só espera, sem e-mail", async () => {
  await dono(); await gente(3); f.defeito = (p) => (p.caminho.startsWith("/v3") ? { status: 429, nome: "muitas" } : null); await repassar(); assert.equal(envios(), 1); assert.equal(dosDonos().length, 0); f.defeito = null; adiantar(2 * MIN); await continuarSaida(); assert.equal(f.debitos.length, 3);
  await gente(2); f.defeito = (p) => (p.caminho.startsWith("/v3") ? { status: 403, nome: "negado" } : null); await repassar(); assert.equal((await verSaida()).parada, true); assert.equal(dosDonos().length, 1); assert.equal(await conta({ situacao: "enviando", esperaMotivo: "limite" }), 2);
});
test("cai sem resposta e bate no limite na volta: nenhum débito em dobro, e o valor nunca volta para a carteira", async () => {
  await gente(6); let n = 0; f.defeito = (p) => (p.caminho.startsWith("/v3") && ++n % 2 ? "cair-depois" : null); comLimite(3); await repassar(); f.defeito = null; for (let i = 0; i < 6; i++) { adiantar(6 * MIN); await conferirPendentes(); await continuarSaida(); }
  assert.equal(f.debitos.length, 3); assert.equal(await conta({ situacao: "falhou" }), 0); assert.equal(await conta({ situacao: "pago" }), 3); f.resultado = () => "REALIZADO"; for (let i = 0; i < 3; i++) { adiantar(61 * MIN); await continuarSaida(); await conferirPendentes(); } assert.equal(await conta({ situacao: "pago" }), 6); assert.equal(f.debitos.length, 6); semEmDobro();
});
test("quem espera vê que o valor está guardado, não antecipa o mesmo ganho, e a antecipação com prazo sai antes", async () => {
  const [a, b] = await gente(2); comLimite(0); await repassar(); const r = await a.n.post("/v1/autonomo/antecipacoes", { missoes: [a.m.id] }); assert.equal(r.corpo.error, "ja-paga"); assert.match(JSON.stringify((await a.n.get("/v1/autonomo/ganhos")).corpo), /Seu Pix está na fila. O valor está guardado/);
  const m = await trabalhou(b, { emHoras: -20 }), ad = await b.n.post("/v1/autonomo/antecipacoes", { missoes: [m.id] }); assert.equal(ad.status, 201, JSON.stringify(ad.corpo)); assert.equal(ad.corpo.situacao, "enviando"); assert.match(ad.corpo.espera, /guardado/);
  f.resultado = () => "REALIZADO"; adiantar(61 * MIN); await continuarSaida(); assert.equal(f.debitos[0].envio, idEnvioDe((await M.Repasse.findOne({ where: { tipo: "antecipado" } })).idExterno));
});
test("chave trocada há pouco espera a equipe mesmo no automático: sai só depois de conferida, e outra troca pede de novo", async () => {
  const [a] = await gente(1), eq = await novaEquipe(); irAoRepasse(); const trocar = async (chave) => { await a.autonomo.reload(); await a.autonomo.update({ pixTipo: "email", pixCifrado: cifrarTexto(chave), pixTrocadoEm: agora(), pixTrocadoPor: "pessoa", pixAnterior: "•" }); }; await trocar("nova@exemplo.com"); await fecharRepasses(); await continuarSaida(); adiantar(6 * MIN); await conferirPendentes();
  const r = await M.Repasse.findOne(); assert.equal(r.esperaMotivo, "chave"); assert.equal(envios(), 0); const soltar = (corpo) => eq.n.post(`/v1/equipe/dinheiro/repasses/${r.id}/soltar`, corpo, { "idempotency-key": randomUUID() }), visto = (await soltar({})).corpo; assert.equal(visto.error, "conferir-chave"); adiantar(MIN); await trocar("outra@exemplo.com"); assert.equal((await soltar({ conferido: visto.alerta.trocadaEm })).corpo.error, "chave-trocada");
  const novo = (await soltar({})).corpo; assert.equal((await soltar({ conferido: novo.alerta.trocadaEm })).status, 200); assert.equal(f.debitos.length, 1); assert.equal([...f.envios.values()][0].favorecido.chave, "outra@exemplo.com");
});
test("pagar à mão um Pix do gateway: só o dono assume, com senha, e nunca o que a Efí tem", async () => {
  const d = await dono(), eq = await novaEquipe(); await gente(3); comLimite(1); await repassar(); const url = (r, x) => `/v1/equipe/dinheiro/repasses/${r.id}/${x}`, corpo = { senha: SENHA, motivo: "O limite não volta hoje." }, chave = () => ({ "idempotency-key": randomUUID() });
  const feito = await M.Repasse.findOne({ where: { esperaMotivo: null } }), preso = await M.Repasse.findOne({ where: { esperaMotivo: ["limite", "recusa"] } }); assert.equal((await d.n.post(url(feito, "assumir"), corpo)).status, 409); assert.equal((await eq.n.post(url(preso, "assumir"), corpo)).status, 403); assert((await d.n.post(url(preso, "assumir"), { ...corpo, senha: "errada-errada" })).status >= 400);
  assert.equal((await eq.n.post(url(preso, "feito"), {}, chave())).corpo.error, "pix-do-gateway"); assert.equal((await d.n.post(url(preso, "assumir"), corpo)).status, 200); f.resultado = () => "REALIZADO"; for (let i = 0; i < 2; i++) { adiantar(61 * MIN); await continuarSaida(); } assert.equal(f.debitos.length, 2, "o assumido não sai pela Efí"); assert.equal((await eq.n.post(url(preso, "feito"), {}, chave())).status, 200); assert.equal((await preso.reload()).situacao, "pago");
});
test("chave que não existe: só aquele Pix volta para a carteira, e a saída não para", async () => {
  const g = await gente(3); await g[1].autonomo.update({ pixTipo: "email", pixCifrado: cifrarTexto("ruim@exemplo.com") }); f.resultado = (b) => (b.favorecido.chave === "ruim@exemplo.com" ? { status: 400, nome: "chave_favorecido_nao_encontrada" } : "REALIZADO"); await repassar(); assert.equal(f.debitos.length, 2); assert.equal(await conta({ situacao: "falhou" }), 1); assert.equal((await verSaida()).parada, false); assert.equal(await M.Ganho.count({ where: { repasseId: null, contaId: g[1].conta.id } }), 1);
});
test("sem credencial ativa, os Pix abrem e esperam; o saldo curto avisa os donos antes", async () => {
  await dono(); await gente(2); f.saldo = "10.00"; await credencial.update({ situacao: "antiga", antigaAte: new Date(+agora() + 90 * 864e5) }); await repassar(); assert.equal(await conta({ situacao: "enviando" }), 2); assert.equal(envios(), 0); await credencial.update({ situacao: "ativa" }); await gente(1); await repassar(); assert(enviados.some((e) => /não cobre os Pix/.test(JSON.stringify(e)))); assert.equal(f.debitos.length, 3);
});
