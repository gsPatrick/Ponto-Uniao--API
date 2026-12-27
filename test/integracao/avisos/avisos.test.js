import assert from "node:assert/strict";
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { avisar, mudou } from "../../../src/features/avisos/avisar.service.js";
import { distribuir } from "../../../src/features/avisos/avisos-distribuir.service.js";
import { entregar } from "../../../src/features/avisos/avisos-entregar.service.js";
import { avisosDe } from "../../../src/features/avisos/avisos-eventos.service.js";
import { semSegredo } from "../../../src/features/avisos/avisos-mensagem.service.js";
import { gestorVe, quandoSai } from "../../../src/features/avisos/avisos-regras.service.js";
import { conferirTelas, pararEventos } from "../../../src/features/eventos/eventos.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { inscricaoValida, usarChaves } from "../../../src/providers/push/index.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { contarConsultas, descer, limpar, modelos, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir } from "../../apoio/index.js";

const { AvisoLido, Conta, Entrega, Evento, Fatura, Inscricao, ListaPessoa, Missao, Participacao, Sessao, Unidade, Autonomo, sequelize } = modelos;
const b64 = (x) => Buffer.from(x).toString("base64url");
const par = createECDH("prime256v1"); par.generateKeys();
const CHAVES = { publica: b64(par.getPublicKey()), privada: b64(par.getPrivateKey()).padStart(43, "A") };

/* O serviço de push de mentira: responde pelo endereço e abre a mensagem como o aparelho abriria. */
const doApoio = globalThis.fetch;
const caixas = new Map(); let recebidos = [], atraso = 0;
function abrir(corpo, { curva, auth }) {
  const derivar = (k, s, i, n) => Buffer.from(hkdfSync("sha256", k, s, i, n));
  const sal = corpo.subarray(0, 16), deles = corpo.subarray(21, 86), dados = corpo.subarray(86);
  const base = derivar(curva.computeSecret(deles), auth, Buffer.concat([Buffer.from("WebPush: info\0"), curva.getPublicKey(), deles]), 32);
  const d = createDecipheriv("aes-128-gcm", derivar(base, sal, "Content-Encoding: aes128gcm\0", 16), derivar(base, sal, "Content-Encoding: nonce\0", 12));
  d.setAuthTag(dados.subarray(-16));
  const texto = Buffer.concat([d.update(dados.subarray(0, -16)), d.final()]);
  assert.equal(texto.at(-1), 2); return JSON.parse(texto.subarray(0, -1));
}
globalThis.fetch = async (url, o) => {
  const caixa = caixas.get(String(url));
  if (!caixa) return doApoio(url, o);
  if (atraso) await new Promise((r) => setTimeout(r, atraso));
  assert.equal(o.redirect, "error"); assert(o.signal);
  if (caixa.status === 201) recebidos.push({ url: String(url), cabecalhos: o.headers, m: abrir(Buffer.from(o.body), caixa) });
  return new Response(null, { status: caixa.status });
};
function aparelho(host = "fcm.googleapis.com") {
  const curva = createECDH("prime256v1"); curva.generateKeys(); const auth = randomBytes(16);
  const endpoint = `https://${host}/fcm/send/${b64(randomBytes(12))}`;
  const caixa = { curva, auth, status: 201 }; caixas.set(endpoint, caixa);
  return { caixa, sub: { endpoint, keys: { p256dh: b64(curva.getPublicKey()), auth: b64(auth) } } };
}
before(subir); after(async () => { await pararEventos(); await descer(); });
beforeEach(async () => { await limpar(); caixas.clear(); recebidos = []; atraso = 0; usarChaves(CHAVES); });

const criar = (dados) => sequelize.transaction((t) => avisar({ tipo: "evento", titulo: "Título", texto: "Texto.", ...dados }, t));
const prefs = (conta, p) => conta.update({ preferencias: { ...conta.preferencias, ...p } });
const SO_PUSH = { canalCelular: true, canalEmail: false };
async function comCelular(pessoa, p = {}) { const a = aparelho(); assert.equal((await pessoa.n.post("/v1/avisos/aparelhos", a.sub)).status, 201); await prefs(pessoa.conta, { ...SO_PUSH, ...p }); return a; }
const correio = async () => { while (await distribuir()); await entregar(); };
const situacoes = async () => (await Entrega.findAll({ order: [["criadoEm", "ASC"]] })).map((e) => `${e.canal} ${e.situacao}`);
/** Um relógio em que são `hora` horas em São Paulo. */
const irPara = (hora) => { const a = new Date(); a.setTime(Date.now()); const h = (a.getUTCHours() - 3 + 24) % 24; adiantar(((hora - h + 24) % 24) * 36e5 - a.getUTCMinutes() * 6e4); };

test("sino: lista, formato do front, contagem, lidos e páginas", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo();
  assert.deepEqual((await a.n.get("/v1/avisos")).corpo, { itens: [], proximo: null, total: 0, novos: 0 });
  for (let i = 0; i < 5; i++) { await criar({ conta: a.conta.id, titulo: `Aviso ${i}` }); adiantar(1000); }
  await criar({ conta: b.conta.id, titulo: "De outra pessoa" });
  const p1 = (await a.n.get("/v1/avisos?limite=2")).corpo;
  assert.deepEqual(p1.itens.map((x) => x.title), ["Aviso 4", "Aviso 3"]); assert.equal(p1.total, 5); assert.equal(p1.novos, 5);
  assert.match(p1.itens[0].id, /^e\d+-/, "o começo do id é o que lib/push/auto.js espera"); assert.match(p1.itens[0].at, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
  assert.equal(p1.itens[0].kind, "evento"); assert.equal(p1.itens[0].to, "voce"); assert.equal(p1.itens[0].lido, false);
  const p2 = (await a.n.get(`/v1/avisos?limite=2&cursor=${p1.proximo}`)).corpo, p3 = (await a.n.get(`/v1/avisos?limite=2&cursor=${p2.proximo}`)).corpo;
  assert.deepEqual([...p2.itens, ...p3.itens].map((x) => x.title), ["Aviso 2", "Aviso 1", "Aviso 0"]); assert.equal(p3.proximo, null);
  const ids = p1.itens.map((x) => x.id);
  assert.deepEqual((await a.n.post("/v1/avisos/lidos", { ids })).corpo, { novos: 3 }); assert.deepEqual((await a.n.post("/v1/avisos/lidos", { ids })).corpo, { novos: 3 });
  assert.deepEqual((await a.n.get("/v1/avisos/novos")).corpo, { novos: 3 });
  assert.equal((await a.n.get("/v1/avisos")).corpo.itens.filter((x) => x.lido).length, 2);
  const base = await avisosDe(a.conta); assert.equal(base.events.length, 5); assert.deepEqual(base.lidos.sort(), ids.sort());
  assert.equal((await b.n.get("/v1/avisos")).corpo.novos, 1);
  assert.equal((await a.n.get("/v1/avisos?cursor=lixo")).status, 400); assert.equal((await a.n.get("/v1/avisos?limite=0")).status, 400);
  assert.equal((await a.n.post("/v1/avisos/lidos", { ids: ["x".repeat(200)] })).status, 400); assert.equal((await a.n.post("/v1/avisos/lidos", { ids, conta: "x" })).status, 400);
  await prefs(a.conta, { canalApp: false }); assert.deepEqual((await a.n.get("/v1/avisos")).corpo.itens, []);
});
test("quem entra no sino: só autônomo e gestor, com a conta ativa", async () => {
  assert.equal((await navegador().get("/v1/avisos")).status, 401);
  assert.equal((await (await novaEquipe()).n.get("/v1/avisos")).status, 403);
  const a = await novoAutonomo(); await a.conta.update({ situacao: "desativada" }); assert.equal((await a.n.get("/v1/avisos")).status, 403);
});
test("empresa: papel, unidade e outra empresa", async () => {
  const { empresa, unidades: [u1, u2], n: dono } = await novaEmpresa({ unidades: ["Centro", "Vila"] }); const outra = await novaEmpresa();
  const gerente = await novoGestor(empresa, "gerente", u1.id), financeiro = await novoGestor(empresa, "financeiro");
  await criar({ empresa: empresa.id, unidade: u1.id, permissao: "missoes", titulo: "missão no centro" });
  await criar({ empresa: empresa.id, unidade: u2.id, permissao: "missoes", titulo: "missão na vila" });
  await criar({ empresa: empresa.id, permissao: "dinheiro", tipo: "limite", titulo: "fatura" });
  await criar({ empresa: empresa.id, tipo: "limite", titulo: "fatura sem permissão" });
  const ve = async (n) => (await n.get("/v1/avisos")).corpo.itens.map((x) => x.title).sort();
  assert.deepEqual(await ve(dono), ["fatura", "fatura sem permissão", "missão na vila", "missão no centro"]);
  assert.deepEqual(await ve(gerente.n), ["missão no centro"]); assert.deepEqual(await ve(financeiro.n), ["fatura", "fatura sem permissão"]); assert.deepEqual(await ve(outra.n), []);
  await gerente.gestor.update({ papel: "financeiro" }); assert.deepEqual(await ve(gerente.n), []);
});
test("pendências do autônomo, iguais às do front", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const a = await novoAutonomo();
  const m = (emHoras, situacao, campos, extra) => novaMissao({ empresa, unidade, emHoras, pessoas: situacao ? [[a.conta, situacao, campos]] : [], ...extra });
  const perto = await m(6, "reservada"), semSaida = await m(-10, "presente"), outro = await m(-30, "analise", { acerto: { kind: "horario", stage: "outro", hours: 4 } });
  const analise = await m(-40, "analise", { acerto: { kind: "saida", stage: "loja", hours: 4 } }), feita = await m(-50, "finalizada"), paga = await m(-60, "finalizada", { horasOkEm: new Date(), valorCentavos: 7633 });
  const cancelada = await m(40, "reservada", {}, { canceladaEm: new Date() }), longe = await m(30, "reservada"), aberta = await m(48);
  await ListaPessoa.create({ contaId: a.conta.id, missaoId: aberta.id, tipo: "avise" });
  const { itens } = (await a.n.get("/v1/avisos")).corpo, por = Object.fromEntries(itens.map((x) => [x.id, x]));
  assert.equal(por[`presenca-${perto.id}`].title, "Confirme sua presença"); assert.equal(por[`problema-${semSaida.id}-novo`].title, "Faltou o check-out");
  assert.equal(por[`problema-${outro.id}-outro`].title, "A loja informou outro horário"); assert.equal(por[`analise-${analise.id}-loja`].title, "Horários em análise");
  assert.match(por[`horas-${feita.id}-false`].text, /R\$\s80,00/); assert.match(por[`horas-${paga.id}-true`].text, /R\$\s76,33/); assert.equal(por[`cancelada-${cancelada.id}`].title, "A loja cancelou a missão");
  assert.equal(por[`abriu-${aberta.id}-0`].title, "Abriu um lugar"); assert(!itens.some((x) => x.mission === longe.id)); assert.equal(itens.length, 8);
  // Só some a presença: horas e Pix são de dinheiro, e ficam no sino mesmo com a escolha desligada (sino-obrigatorio.test.js).
  await prefs(a.conta, { lembrete: false, pagamentos: false }); const ficou = (await a.n.get("/v1/avisos")).corpo.itens; assert.equal(ficou.length, 7); assert(!ficou.some((x) => x.id.startsWith("presenca-")));
});
test("missão perto só com a posição dos dois lados e as escolhas da pessoa", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const a = await novoAutonomo({ latitude: -23.55, longitude: -46.63 });
  const longe = await novaMissao({ empresa, unidade, latitude: -23.6, longitude: -46.7 }), perto = await novaMissao({ empresa, unidade, latitude: -23.551, longitude: -46.631 }); await novaMissao({ empresa, unidade });
  const vaga = async () => (await a.n.get("/v1/avisos")).corpo.itens.find((x) => x.kind === "perto")?.mission;
  assert.equal(await vaga(), perto.id); await prefs(a.conta, { bloqueados: [perto.dia, longe.dia] }); assert.equal(await vaga(), undefined);
  await prefs(a.conta, { bloqueados: [], perto: false }); assert.equal(await vaga(), undefined);
  await prefs(a.conta, { perto: true }); await Autonomo.update({ latitude: -3.1, longitude: -60 }, { where: { contaId: a.conta.id } }); assert.equal(await vaga(), undefined, "Manaus não é perto de São Paulo"); await Autonomo.update({ latitude: null }, { where: { contaId: a.conta.id } }); assert.equal(await vaga(), undefined);
});
test("pendências da empresa, com papel e limite do mês", async () => {
  const { empresa, unidades: [unidade], n } = await novaEmpresa({ limiteCentavos: 9000 }); const gente = [await novoAutonomo({ nome: "Caio Reis" }), await novoAutonomo({ nome: "Lia Souza" })];
  const vaga = await novaMissao({ empresa, unidade, emHoras: 5, vagas: 3 }), agora = await novaMissao({ empresa, unidade, emHoras: -1, pessoas: gente.map((g, i) => [g.conta, "presente", { entradaEm: new Date(Date.now() - 5e6 + i * 1000) }]) });
  const fim = await novaMissao({ empresa, unidade, emHoras: -8, vagas: 2, pessoas: [[gente[0].conta, "confirmada"], [gente[1].conta, "finalizada"]] });
  const f = await Fatura.create({ empresaId: empresa.id, competencia: "2026-11", vencimento: "2026-12-28", fechadaEm: new Date(), totalCentavos: 123456 });
  const { itens } = (await n.get("/v1/avisos")).corpo, por = Object.fromEntries(itens.map((x) => [x.id, x]));
  assert.equal(por[`v${vaga.id}`].title, "Faltam 3 pessoas"); assert.equal(por[`c${agora.id}2`].title, "Caio e Lia chegaram"); assert.equal(por[`s${fim.id}`].title, "1 pessoa sem check-in");
  assert.equal(por[`h${fim.id}`].title, "Confirme as horas de 1 pessoa"); assert.match(por[f.id].text, /^Novembro de 2026, R\$\s1\.234,56\.$/); assert(itens.some((x) => x.id.startsWith("l") && x.title === "Limite do mês passou"));
  const gerente = await novoGestor(empresa, "gerente"), financeiro = await novoGestor(empresa, "financeiro");
  assert(!(await gerente.n.get("/v1/avisos")).corpo.itens.some((x) => x.kind === "limite")); assert.deepEqual([...new Set((await financeiro.n.get("/v1/avisos")).corpo.itens.map((x) => x.kind))].sort(), ["chegou", "fatura", "limite"]);
});
test("aviso de missão que o sino já mostra não aparece duas vezes", async () => {
  const { empresa, unidades: [unidade], n } = await novaEmpresa(); const a = await novoAutonomo();
  const m = await novaMissao({ empresa, unidade, emHoras: 6, pessoas: [[a.conta, "reservada"]] });
  await criar({ conta: a.conta.id, tipo: "presenca", missao: m.id }); await criar({ conta: a.conta.id, tipo: "lembrete", missao: m.id }); await criar({ empresa: empresa.id, tipo: "chegou", missao: m.id }); await criar({ empresa: empresa.id, tipo: "desistiu", titulo: "Caio cancelou", missao: m.id });
  assert.deepEqual((await avisosDe(a.conta)).events, []); assert.deepEqual((await a.n.get("/v1/avisos")).corpo.itens.map((x) => x.id), [`presenca-${m.id}`]);
  assert.deepEqual((await n.get("/v1/avisos")).corpo.itens.filter((x) => x.id[0] === "e").map((x) => x.title), ["Caio cancelou"]);
});

test("inscrição: só endereço de serviço conhecido, por https", async () => {
  const a = await novoAutonomo(), { sub } = aparelho();
  assert.deepEqual((await navegador().get("/v1/avisos/chave")).corpo, { chave: CHAVES.publica });
  for (const e of ["http://fcm.googleapis.com/x", "https://exemplo.com/x", "https://fcm.googleapis.com.mau.com/x", "https://127.0.0.1/x", "https://fcm.googleapis.com:8443/x", "https://a:b@fcm.googleapis.com/x", "https://mau.com/fcm.googleapis.com", "https://xfcm.googleapis.com/x", "file:///etc/passwd", "https://push.apple.com@mau.com/"]) {
    assert.equal((await a.n.post("/v1/avisos/aparelhos", { ...sub, endpoint: e })).status, 400, e); assert(!inscricaoValida({ endpoint: e, ...sub.keys }), e);
  }
  assert.equal((await a.n.post("/v1/avisos/aparelhos", { ...sub, keys: { ...sub.keys, auth: "abc" } })).status, 400);
  for (const h of ["web.push.apple.com", "updates.push.services.mozilla.com", "db5p.notify.windows.com"]) assert.equal((await a.n.post("/v1/avisos/aparelhos", { ...aparelho(h).sub, expirationTime: null })).status, 201, h);
  assert.equal(await Inscricao.count(), 3); assert.equal((await navegador().post("/v1/avisos/aparelhos", sub)).status, 401);
  usarChaves(null); assert.deepEqual([(await a.n.get("/v1/avisos/chave")).status, (await a.n.get("/v1/avisos/chave")).corpo.error], [503, "desligado"]); assert.equal((await a.n.post("/v1/avisos/aparelhos", sub)).status, 503);
});
test("inscrição: repetir não duplica, troca de conta, remoção e teto por conta", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo(), { sub } = aparelho();
  await Promise.all([1, 2, 3].map(() => a.n.post("/v1/avisos/aparelhos", sub))); assert.equal(await Inscricao.count(), 1);
  assert.equal((await b.n.delete("/v1/avisos/aparelhos", { endpoint: sub.endpoint })).status, 204); assert.equal(await Inscricao.count(), 1, "ninguém tira o aparelho dos outros");
  await b.n.post("/v1/avisos/aparelhos", sub); assert.deepEqual((await Inscricao.findAll()).map((i) => i.contaId), [b.conta.id]);
  assert.equal((await b.n.delete("/v1/avisos/aparelhos", {})).status, 204); assert.equal(await Inscricao.count(), 0); assert.equal((await b.n.delete("/v1/avisos/aparelhos")).status, 204);
  for (let i = 0; i < 12; i++) await a.n.post("/v1/avisos/aparelhos", aparelho().sub); assert.equal(await Inscricao.count(), 10);
});
test("botão de teste: chega no aparelho, com limite, e tira o que sumiu", async () => {
  const a = await novoAutonomo(); assert.equal((await a.n.post("/v1/avisos/teste", { kind: "presenca" })).status, 404);
  const { caixa, sub } = await comCelular(a);
  assert.deepEqual((await a.n.post("/v1/avisos/teste", { kind: "presenca", endpoint: sub.endpoint })).corpo, { ok: true });
  const [{ m, cabecalhos }] = recebidos; assert.equal(m.web_push, 8030); assert.equal(m.notification.title, "Confirme sua presença"); assert.match(m.notification.body, /\(Teste\)$/); assert.equal(m.ponto.action, "Confirmar");
  assert.match(cabecalhos.Authorization, /^vapid t=.+\..+\..+, k=/); assert.equal(cabecalhos.TTL, "60"); assert.equal(cabecalhos.Urgency, "high");
  assert.equal((await a.n.post("/v1/avisos/teste", { kind: "chegou" })).status, 400, "exemplo da outra área"); assert.equal((await a.n.post("/v1/avisos/teste", { kind: "x" })).status, 400);
  caixa.status = 500; assert.equal((await a.n.post("/v1/avisos/teste", { kind: "pix" })).status, 502);
  caixa.status = 410; const r = await a.n.post("/v1/avisos/teste", { kind: "pix" }); assert.deepEqual([r.status, r.corpo.error], [410, "sumiu"]); assert.equal(await Inscricao.count(), 0);
  await comCelular(a); await a.n.post("/v1/avisos/teste", { kind: "pix" }); await a.n.post("/v1/avisos/teste", { kind: "pix" }); const cheio = await a.n.post("/v1/avisos/teste", { kind: "pix" });
  assert.deepEqual([cheio.status, cheio.corpo.error], [429, "muitos"]); assert(cheio.cabecalhos.get("retry-after"));
});

test("entrega: push e e-mail conforme as escolhas; WhatsApp fica dispensado", async () => {
  const a = await novoAutonomo(); await comCelular(a, { canalEmail: true, canalWhats: true });
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const m = await novaMissao({ empresa, unidade });
  await criar({ conta: a.conta.id, titulo: "A loja liberou sua entrada", texto: "Caixa. Boa missão!", missao: m.id }); await correio();
  assert.deepEqual((await situacoes()).sort(), ["email enviada", "push enviada", "whats dispensada"]); assert.match((await Entrega.findOne({ where: { canal: "whats" } })).erro, /fornecedor/);
  const { notification: n } = recebidos[0].m; assert.equal(n.title, "A loja liberou sua entrada"); assert(n.navigate.endsWith(`/autonomo/missoes?missao=${m.id}`)); assert.equal(n.app_badge, "1");
  assert.equal(enviados.at(-1).para, a.conta.email); await correio(); assert.equal(recebidos.length, 1, "rodar de novo não repete");
});
test("padrões de quem nunca mexeu: e-mail sim, celular não; escolha desligada não sai", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo(), c = await novoAutonomo(); await prefs(b.conta, { pagamentos: false }); await prefs(c.conta, { comprovante: false });
  for (const x of [a, b, c]) await criar({ conta: x.conta.id, tipo: "pix" }); await criar({ conta: a.conta.id, tipo: "horas" }); await correio();
  assert.deepEqual(enviados.map((e) => e.para).sort(), [a.conta.email, c.conta.email].sort(), "o Pix com comprovante já manda o próprio e-mail"); assert.equal(recebidos.length, 0);
});
test("nunca valor, documento ou código na tela bloqueada", async () => {
  assert.equal(semSegredo("Caixa, hoje. R$ 80,00 no Pix. Venha.", ""), "Caixa, hoje. Venha."); assert.equal(semSegredo("O código é 123456.", "Toque para ver."), "Toque para ver.");
  for (const s of ["CPF 529.982.247-25", "CPF 52998224725", "CNPJ 12.ABC.345/01DE-35", "R$ 5"]) assert.equal(semSegredo(s, "x"), "x"); assert.equal(semSegredo("Caixa, Sex, 25/12, 14h às 18h.", ""), "Caixa, Sex, 25/12, 14h às 18h.");
  const a = await novoAutonomo(); await comCelular(a); await criar({ conta: a.conta.id, titulo: "Recebeu R$ 90", texto: "Use 654321. Tudo certo." }); await correio();
  assert.equal(recebidos[0].m.notification.title, "Ponto União"); assert.equal(recebidos[0].m.notification.body, "Tudo certo.");
});
test("Não perturbe: espera a faixa acabar, menos o que é da missão do dia", async () => {
  const p = { silencio: true, silencioDe: "22", silencioAte: "7" }, em = (s) => new Date(s);
  assert.equal(quandoSai("autonomo", "horas", p, em("2026-12-25T02:30:00Z")).toISOString(), "2026-12-25T10:00:00.000Z"); assert.equal(quandoSai("autonomo", "horas", p, em("2026-12-25T06:00:00Z")).toISOString(), "2026-12-25T10:00:00.000Z");
  assert.equal(quandoSai("autonomo", "horas", p, em("2026-12-25T02:30:00Z"), "America/Manaus").toISOString(), "2026-12-25T11:00:00.000Z", "22h30 em Manaus: sai às 7h de lá"); assert.equal(+quandoSai("autonomo", "lembrete", p, em("2026-12-25T02:30:00Z")), +em("2026-12-25T02:30:00Z"));
  assert.equal(+quandoSai("autonomo", "horas", { ...p, silencioAte: "22" }, em("2026-12-25T02:30:00Z")), +em("2026-12-25T02:30:00Z")); assert.equal(+quandoSai("autonomo", "horas", p, em("2026-12-25T15:00:00Z")), +em("2026-12-25T15:00:00Z"));
  irPara(23); const a = await novoAutonomo(); await comCelular(a, p); await criar({ conta: a.conta.id, tipo: "horas", titulo: "Horas" }); await criar({ conta: a.conta.id, tipo: "maisTempo", titulo: "Mais tempo" });
  await correio(); assert.deepEqual(recebidos.map((r) => r.m.notification.title), ["Mais tempo"]); adiantar(9 * 36e5); await correio(); assert.deepEqual(recebidos.map((r) => r.m.notification.title), ["Mais tempo", "Horas"]);
});
test("enquanto espera, a pessoa pode desligar, ler ou sair da empresa", async () => {
  irPara(23); const noite = { silencio: true }; const [a, b] = [await novoAutonomo(), await novoAutonomo()]; const { empresa, unidades: [u] } = await novaEmpresa(); const g = await novoGestor(empresa, "gerente", u.id);
  for (const x of [a, b, g]) await comCelular(x, noite); for (const x of [a, b]) await criar({ conta: x.conta.id, tipo: "horas" }); await criar({ empresa: empresa.id, unidade: u.id, tipo: "horas" });
  await distribuir(); await prefs(a.conta, { pagamentos: false }); await g.gestor.update({ papel: "financeiro" });
  const e = await Evento.findOne({ where: { contaId: b.conta.id } }); await AvisoLido.create({ contaId: b.conta.id, chave: `e${e.em.getTime()}-${e.id}`, em: new Date(Date.now() + 864e5) });
  adiantar(9 * 36e5); await correio(); assert.equal(recebidos.length, 0); assert.deepEqual((await Entrega.findAll({ where: { canal: "push" } })).map((x) => x.erro).sort(), ["A pessoa desligou.", "Esta pessoa não recebe mais.", "Já foi lido no sino."]);
});
test("mais de três juntos viram um só; três saem separados", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo(); await comCelular(a); await comCelular(b, { canalEmail: true });
  for (let i = 0; i < 3; i++) await criar({ conta: a.conta.id, titulo: `A${i}` }); for (let i = 0; i < 4; i++) await criar({ conta: b.conta.id, titulo: `B${i}` }); await correio();
  const textos = recebidos.map((r) => r.m.notification); assert.deepEqual(textos.filter((t) => t.title.startsWith("A")).map((t) => t.title), ["A0", "A1", "A2"]);
  assert.deepEqual(textos.filter((t) => !t.title.startsWith("A")).map((t) => t.body), ["Você tem 4 avisos novos."]); assert.deepEqual(enviados.map((e) => e.assunto), ["Você tem 4 avisos novos"]);
});
test("aparelho que sumiu é esquecido; falha tenta de novo, só onde faltou, e desiste", async () => {
  const a = await novoAutonomo(); const bom = await comCelular(a), ruim = await comCelular(a), sumiu = await comCelular(a); ruim.caixa.status = 503; sumiu.caixa.status = 404;
  await criar({ conta: a.conta.id }); await correio(); assert.equal(await Inscricao.count(), 2); assert.equal(recebidos.length, 1);
  await correio(); assert.equal(recebidos.length, 1, "espera antes de tentar"); adiantar(61e3); ruim.caixa.status = 201; await correio();
  assert.deepEqual(recebidos.map((r) => r.url), [bom.sub.endpoint, ruim.sub.endpoint]); assert.deepEqual(await situacoes(), ["push enviada"]);
  ruim.caixa.status = 500; await criar({ conta: a.conta.id }); for (let i = 0; i < 8; i++) { await correio(); adiantar(3 * 36e5); }
  const ultima = await Entrega.findOne({ order: [["criadoEm", "DESC"]] }); assert.deepEqual([ultima.situacao, ultima.tentativas], ["falhou", 5]);
});
test("sessão encerrada não recebe", async () => {
  const a = await novoAutonomo(); await comCelular(a); await Sessao.update({ encerradaEm: new Date() }, { where: { contaId: a.conta.id } }); await criar({ conta: a.conta.id }); await correio();
  assert.equal(recebidos.length, 0); assert.deepEqual(await situacoes(), ["push dispensada"]);
});
test("várias cópias da API juntas: cada aviso sai uma vez, sem transação aberta durante a rede", async () => {
  const gente = await Promise.all(Array.from({ length: 8 }, () => novoAutonomo())); for (const g of gente) await comCelular(g);
  for (const g of gente) for (let i = 0; i < 3; i++) await criar({ conta: g.conta.id, titulo: `T${i}` }); atraso = 60;
  await Promise.all(Array.from({ length: 4 }, distribuir)); const indo = Promise.all(Array.from({ length: 4 }, entregar)); await new Promise((r) => setTimeout(r, 40));
  const [[{ abertas }]] = await sequelize.query("SELECT count(*)::int AS abertas FROM pg_stat_activity WHERE datname = current_database() AND state LIKE 'idle in transaction%'"); assert.equal(abertas, 0);
  await indo; assert.equal(recebidos.length, 24); assert.equal(await Entrega.count({ where: { situacao: "enviada" } }), 24);
});
test("API que caiu no meio do envio: outra retoma depois da posse vencer", async () => {
  const a = await novoAutonomo(); await comCelular(a); await criar({ conta: a.conta.id }); await distribuir();
  await sequelize.query("UPDATE entregas SET tentativas = 1, proxima_em = :em", { replacements: { em: new Date(Date.now() + 18e4) } }); await entregar(); assert.equal(recebidos.length, 0); adiantar(4 * 6e4); await entregar(); assert.equal(recebidos.length, 1);
});
test("empresa: cada gestor pelo papel, e aviso com hora marcada velho não sai", async () => {
  const { empresa, unidades: [u1, u2] } = await novaEmpresa({ unidades: ["A", "B"] }); const g1 = await novoGestor(empresa, "gerente", u1.id), g2 = await novoGestor(empresa, "gerente", u2.id), f = await novoGestor(empresa, "financeiro");
  await criar({ empresa: empresa.id, unidade: u1.id, tipo: "horas", titulo: "Horas para confirmar" }); await correio(); const foram = enviados.map((e) => e.para); assert(foram.includes(g1.conta.email)); assert(!foram.includes(g2.conta.email)); assert(!foram.includes(f.conta.email)); assert.equal(foram.length, 2);
  assert(!gestorVe({ empresaId: "x", papel: "dono" }, { empresaId: "y" })); enviados.length = 0; await criar({ empresa: empresa.id, unidade: u1.id, tipo: "vagas" }); adiantar(3 * 36e5); await correio(); assert.equal(enviados.length, 0);
});
test("volume: 600 avisos e 300 missões respondem sem uma consulta por linha", async () => {
  const { empresa, unidades: [unidade], n } = await novaEmpresa(); const a = await novoAutonomo(); const m = await novaMissao({ empresa, unidade, emHoras: -30 });
  const copia = { ...m.get({ plain: true }) }; delete copia.id; const ms = await Missao.bulkCreate(Array.from({ length: 300 }, () => ({ ...copia }))); await Participacao.bulkCreate(ms.map((x) => ({ missaoId: x.id, contaId: a.conta.id, situacao: "finalizada" })));
  await Evento.bulkCreate(Array.from({ length: 600 }, (_, i) => ({ contaId: a.conta.id, tipo: "evento", titulo: `N${i}`, texto: "", em: new Date(Date.now() - i * 1000) })));
  const [r, dela] = await contarConsultas(() => a.n.get("/v1/avisos")), [g, daLoja] = await contarConsultas(() => n.get("/v1/avisos"));
  assert.equal(r.corpo.total, 900); assert.equal(g.corpo.total, 300); assert(dela + daLoja < 30, `${dela} e ${daLoja} consultas`); // o tempo se mede na carga
});

/* Mudança ao vivo */
async function ouvir(n, caminho = "/v1/eventos", extra = {}) {
  const parar = new AbortController(); const eventos = [];
  const cookie = [...n.cookies].map(([k, v]) => `${k}=${v}`).join("; "); const res = await doApoio(`${n.origem}/api${caminho}`, { headers: { ...n.cabecalhos, cookie, ...extra }, signal: parar.signal });
  if (res.status !== 200) { parar.abort(); return { status: res.status }; }
  let fim = false, resto = ""; const ler = (async () => { try { for await (const p of res.body) { resto += Buffer.from(p); const partes = resto.split("\n\n"); resto = partes.pop(); for (const x of partes) { const e = /event: (.+)/.exec(x)?.[1]; if (e) eventos.push([e, JSON.parse(/data: (.+)/.exec(x)[1])]); } } } catch { /* fechado */ } fim = true; })();
  return { status: 200, res, eventos, fechar: () => parar.abort(), ler, acabou: () => fim };
}
const ate = async (fn, ms = 15_000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error("não chegou a tempo"); await new Promise((r) => setTimeout(r, 15)); } };
/** O navegador de apoio não mostra a porta nem o token: abre uma sessão própria. */
async function tela(conta) {
  const { segredo, resumo } = await import("../../../src/utils/cripto.js"); const token = segredo(); const sessao = await Sessao.create({ contaId: conta.id, tokenHash: resumo(token), ultimoAcesso: new Date() });
  return { sessao, n: { cookies: new Map(), cabecalhos: { authorization: `Bearer ${token}` }, origem: await porta() } };
}
let achada; const porta = async () => { if (achada) return achada; const real = globalThis.fetch; globalThis.fetch = (u, o) => { achada = new URL(String(u)).origin; return real(u, o); }; await navegador().get("/ping"); globalThis.fetch = real; return achada; };

test("ao vivo: cada tela só recebe o que pode ver", async () => {
  const { empresa, unidades: [u1, u2], conta: dono } = await novaEmpresa({ unidades: ["A", "B"] }); const g2 = await novoGestor(empresa, "gerente", u2.id), fin = await novoGestor(empresa, "financeiro"), outra = await novaEmpresa(), a = await novoAutonomo(), b = await novoAutonomo();
  const abertas = {}; for (const [k, c] of Object.entries({ dono, g2: g2.conta, fin: fin.conta, outra: outra.conta, a: a.conta, b: b.conta })) abertas[k] = await ouvir((await tela(c)).n);
  assert.match(abertas.a.res.headers.get("content-type"), /event-stream/); assert.equal(abertas.a.res.headers.get("content-encoding"), null); await ate(() => Object.values(abertas).every((x) => x.eventos.length));
  assert.deepEqual(abertas.a.eventos, [["ligado", {}]]);
  await sequelize.transaction((t) => mudou({ missao: "m1", empresa: empresa.id, unidade: u1.id, contas: [a.conta.id] }, t)); await criar({ empresa: empresa.id, unidade: u2.id, permissao: "horas" }); await criar({ conta: b.conta.id }); await sequelize.transaction((t) => mudou({ empresa: empresa.id }, t));
  await ate(() => abertas.dono.eventos.length === 4 && abertas.b.eventos.length === 2 && abertas.g2.eventos.length === 3); await new Promise((r) => setTimeout(r, 100));
  const viu = (k) => abertas[k].eventos.slice(1).map(([, d]) => d); assert.deepEqual(viu("a"), [{ missao: "m1", aviso: false }]); assert.deepEqual(viu("b"), [{ aviso: true }]); assert.deepEqual(viu("outra"), []); assert.deepEqual(viu("g2"), [{ aviso: true }, { aviso: false }]); assert.deepEqual(viu("fin"), [{ missao: "m1", aviso: false }, { aviso: false }]);
  Object.values(abertas).forEach((x) => x.fechar());
});
test("ao vivo: ação desfeita não avisa, retomada pede tudo, limite por conta e sessão encerrada", async () => {
  assert.equal((await navegador().get("/v1/eventos")).status, 401); const a = await novoAutonomo(), t = await tela(a.conta); const um = await ouvir(t.n, "/v1/eventos", { "last-event-id": "1-1" }); await ate(() => um.eventos.length); assert.equal(um.eventos[0][0], "tudo");
  await assert.rejects(sequelize.transaction(async (x) => { await avisar({ conta: a.conta.id, tipo: "evento", titulo: "x" }, x); throw new Error("caiu"); }));
  const mais = await Promise.all(Array.from({ length: 8 }, () => ouvir(t.n))); assert.equal(mais.filter((x) => x.status === 200).length, 5); assert.equal(mais.filter((x) => x.status === 429).length, 3);
  assert.equal(um.eventos.length, 1); await t.sessao.update({ encerradaEm: new Date() }); await conferirTelas(); await ate(() => um.acabou()); assert.equal(um.eventos.at(-1)[0], "sair"); await ate(() => mais.filter((x) => x.status === 200).every((x) => x.acabou()));
});
test("ao vivo: a conexão com o banco cai e volta sozinha", async () => {
  const a = await novoAutonomo(), um = await ouvir((await tela(a.conta)).n); await ate(() => um.eventos.length);
  await sequelize.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query ILIKE 'LISTEN%' AND pid <> pg_backend_pid()"); await ate(() => um.eventos.some(([e]) => e === "tudo"), 5000);
  await criar({ conta: a.conta.id }); await ate(() => um.eventos.some(([e, d]) => e === "mudou" && d.aviso)); um.fechar();
});
test("ao vivo: papel trocado vale na conferência, e encerrar a API fecha as telas", async () => {
  const { empresa, unidades: [u] } = await novaEmpresa(); const g = await novoGestor(empresa, "gerente"), um = await ouvir((await tela(g.conta)).n); await ate(() => um.eventos.length);
  await g.gestor.update({ papel: "financeiro" }); await conferirTelas(); await criar({ empresa: empresa.id, unidade: u.id, permissao: "horas" }); await criar({ empresa: empresa.id, unidade: u.id, permissao: "dinheiro" }); await ate(() => um.eventos.length === 2); await new Promise((r) => setTimeout(r, 80)); assert.equal(um.eventos.length, 2);
  await pararEventos(); await ate(() => um.acabou()); assert.equal((await ouvir((await tela(g.conta)).n)).status, 503); assert(Unidade && Conta);
});

test("sino: aviso que diz \"toque para ver\" leva à tela certa; o de missão continua abrindo a missão", async () => {
  const a = await novoAutonomo(), loja = await novaEmpresa(), da = (tipo) => ({ empresa: loja.empresa.id, tipo });
  await criar({ conta: a.conta.id, tipo: "antecipacao" }); await criar({ conta: a.conta.id, tipo: "evento" });
  for (const t of ["fatura", "limite", "recarga"]) await criar(da(t));
  const telas = async (n, area) => Object.fromEntries((await n.get(`/v1/${area}/base`)).corpo.events.map((e) => [e.kind, e.href]));
  assert.deepEqual(await telas(a.n, "autonomo"), { antecipacao: "/autonomo/ganhos", evento: undefined });
  assert.deepEqual(await telas(loja.n, "empresa"), { fatura: "/empresa/faturas?aba=fatura", limite: "/empresa/faturas?aba=gastos", recarga: "/empresa/faturas?aba=saldo" });
});
