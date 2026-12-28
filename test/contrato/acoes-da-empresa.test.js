/** As ações do próprio site (services/live/acoes/empresa.js) contra a API de verdade: o endereço existe, o corpo é aceito e a base muda como a tela espera. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import * as sFaturas from "../../src/features/faturas/faturas.schema.js";
import { lancar } from "../../src/features/saldo/saldo-lancar.service.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { doFront } from "../apoio/front.js";
import { comprovar, descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, novoGestor, SENHA, subir } from "../apoio/index.js";

const { default: ACOES, fields: CAMPOS } = await doFront("services/live/acoes/empresa.js");
before(subir); after(descer); beforeEach(limpar);
const chamar = (n) => async (metodo, caminho, corpo) => { const r = await n[metodo.toLowerCase()](`/v1${caminho}`, corpo); if (r.status >= 400) throw Object.assign(new Error(`${metodo} ${caminho}: ${r.status} ${JSON.stringify(r.corpo)}`), { status: r.status, code: r.corpo.error }); return r.status === 204 ? null : r.corpo; };
const fazer = async (n, nome, ...args) => { const a = ACOES[nome], call = chamar(n), r = a.run ? await a.run(call, ...args) : await call(...a.send(...args)); return a.back ? a.back(r, ...args) : r; };
const salvar = (n, campo, patch, antes = {}) => { const g = CAMPOS.find((f) => f.of.includes(campo)), call = chamar(n); return g.run ? g.run(call, patch, antes) : call(...g.send(patch, antes)); };
const base = (n) => chamar(n)("GET", "/empresa/base");
const FOLHA = { roleId: "caixa", start: 8, hours: 4, seats: 2, notes: "Procure a Rosa.", needs: { rating: 0, trainings: ["caixa"], seal: "" }, perks: [], bonus: 0, rate: 0, by: "Rosa", address: "Rua" };

test("publicar, mudar e cancelar: a missão aparece na base com o que a tela mandou", async () => {
  const e = await novaEmpresa(), [u] = e.unidades; await lancar({ unidadeId: u.id, por: "", tipo: "recarga", centavos: 100000, texto: "Pix", chave: "r1" });
  const [id, ...mais] = await fazer(e.n, "publish", { ...FOLHA, unit: u.id, days: [somarDias(diaEm(agora()), 3)] }); assert.deepEqual(mais, []);
  let m = (await base(e.n)).missions.find((x) => x.id === id); assert.deepEqual([m.role, m.unit, m.seats, m.notes], ["caixa", u.id, 2, "Procure a Rosa."]);
  await fazer(e.n, "editDetails", id, { seats: 1, notes: "Entre pela lateral." }); m = (await base(e.n)).missions.find((x) => x.id === id); assert.deepEqual([m.seats, m.notes], [1, "Entre pela lateral."]);
  await fazer(e.n, "cancelMission", id, "Choveu"); assert((await base(e.n)).missions.find((x) => x.id === id).canceled);
});
test("cada resposta da equipe da missão é aceita e muda a situação da pessoa", async () => {
  const e = await novaEmpresa(), [u] = e.unidades; await lancar({ unidadeId: u.id, por: "", tipo: "recarga", centavos: 1e6, texto: "Pix", chave: "r1" });
  const fez = async (emHoras, situacao, campos, passos) => {
    const { conta } = await novoAutonomo(), m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras, pessoas: [] }); await M.Participacao.create({ missaoId: m.id, contaId: conta.id, situacao, ...(typeof campos === "function" ? campos(m) : campos) });
    for (const [nome, args, espera] of passos) { await fazer(e.n, nome, m.id, ...args(conta.id, m)); const p = (await base(e.n)).missions.find((x) => x.id === m.id).people.find((x) => x.id === conta.id); assert.equal(espera(p), true, `${nome}: ${JSON.stringify(p)}`); }
  };
  /** A hora do relógio, a tantas horas do começo da missão. */
  const hora = (m, h) => { const min = (m.inicioMin + h * 60) % 1440; return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`; };
  const ido = (h) => new Date(+agora() + h * 36e5), feita = () => ({ entradaEm: ido(-10), saidaEm: ido(-6) });
  await fez(-10, "finalizada", feita, [["confirmHours", (p) => [p], (p) => p.hoursOk], ["ratePerson", (p) => [p, 5, "Pontual"], (p) => p.rating === 5]]);
  await fez(-10, "finalizada", feita, [["proposeHours", (p, m) => [p, hora(m, 0), hora(m, 2), "Saiu antes"], (p) => p.issue?.stage === "outro"]]);
  await fez(-10, "confirmada", {}, [["markAbsent", (p) => [p], (p) => p.status === "falta"], ["undoAbsent", (p) => [p], (p) => p.status !== "falta"]]);
  const relato = (m) => ({ acerto: { stage: "loja", kind: "horario", hours: 3, from: hora(m, 0), to: hora(m, 3), reason: "esqueci", text: "", on: diaEm(agora()) } });
  await fez(-10, "analise", relato, [["settleIssue", (p) => [p], (p) => p.status === "finalizada" && p.hoursOk]]);
  await fez(-1, "confirmada", {}, [["letIn", (p) => [p], (p) => p.status === "presente"], ["offerExtra", (p) => [p, 0.5], (p) => p.extra?.stage === "pedida"], ["letOut", (p) => [p], (p) => p.status === "finalizada"]]);
  await fez(-10, "barrada", { negada: { stage: "loja" } }, [["answerDenied", (p) => [p, false], (p) => p.denied?.stage === "revisao"]]);
  // storeDisagrees manda a hora antes da pessoa
  const { conta } = await novoAutonomo(), m = await novaMissao({ empresa: e.empresa, unidade: u, emHoras: -10, pessoas: [] }); await M.Participacao.create({ missaoId: m.id, contaId: conta.id, situacao: "analise", ...relato(m) });
  await fazer(e.n, "storeDisagrees", m.id, hora(m, 2), conta.id); assert.equal((await base(e.n)).missions.find((x) => x.id === m.id).people[0].issue.stage, "outro");
  await fez(-10, "confirmada", {}, [["fillHours", (p, x) => [p, hora(x, 0), hora(x, 4)], (p) => p.hoursOk]]);
});
test("favoritar e bloquear, ida e volta, com o que a base mostra", async () => {
  const e = await novaEmpresa(), { conta } = await novoAutonomo(); await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -30, pessoas: [[conta, "finalizada", { entradaEm: agora(), saidaEm: agora() }]] });
  for (const [nome, lista] of [["toggleFavorite", "favorites"], ["toggleBlock", "blocked"]]) for (const espera of [[conta.id], []]) { await fazer(e.n, nome, conta.id); assert.deepEqual((await base(e.n)).company[lista], espera, nome); }
});
test("unidades, gestores, cobrança, dados e modelos: o que a tela salva é o que a base devolve", async () => {
  const e = await novaEmpresa({ email: "loja@loja.com", modo: "saldo" }); await e.conta.update({ senhaHash: await guardarSenha(SENHA) });
  await fazer(e.n, "saveUnit", { nome: "Sul", cep: "", endereco: "Rua Nova, 10, Centro", chegada: "" }); let s = (await base(e.n)).settings; const sul = s.unidades.find((u) => u.nome === "Sul");
  await fazer(e.n, "saveUnit", { ...sul, nome: "Sul 2" }); await fazer(e.n, "removeUnit", sul.id); s = (await base(e.n)).settings; assert.equal(s.unidades.length, 1); assert.deepEqual(s.unidadesAntigas.map((u) => u.nome), ["Sul 2"]);
  const novo = await fazer(e.n, "inviteManager", { id: "", nome: "Ana Dias", email: "ana@loja.com", papel: "gerente", unidade: "" }); assert(novo.id && novo.conviteVenceEm);
  assert.equal((await fazer(e.n, "saveManager", { ...novo, email: "certa@loja.com" })).novo, true); assert.equal((await fazer(e.n, "saveManager", { ...novo, email: "certa@loja.com", papel: "financeiro" })).novo, undefined); assert((await fazer(e.n, "resendInvite", novo.id)).id); await fazer(e.n, "removeManager", novo.id, true, "");
  const g = await novoGestor(e.empresa, "gerente"); const dela = (await base(e.n)).settings.gestores.find((x) => x.id === g.gestor.id); await fazer(e.n, "saveManager", { ...dela, papel: "financeiro" }); await fazer(e.n, "removeManager", dela.id, undefined, SENHA);
  await salvar(e.n, "nome", { nome: "Loja Nova" }); await salvar(e.n, "sobre", { sobre: "Uma loja boa de trabalhar." }); await salvar(e.n, "limite", { limite: "2000" }); await salvar(e.n, "autoHoras", { autoHoras: "48" }); await salvar(e.n, "emailFatura", { emailFatura: "fin@loja.com" });
  const { by, address, days, ...forma } = FOLHA, modelo = { id: 1, ...forma, unit: e.unidades[0].id, rating: 0, trainings: [], seal: "", contact: "", seen: 20 }; delete modelo.needs;
  await salvar(e.n, "modelos", { modelos: [modelo] }, { modelos: [] }); s = (await base(e.n)).settings;
  assert.deepEqual([s.nome, s.sobre, s.limite, s.autoHoras, s.emailFatura, s.modelos.length, s.gestores.length], ["Loja Nova", "Uma loja boa de trabalhar.", "2000", "48", "fin@loja.com", 1, 1]);
  await salvar(e.n, "modelos", { modelos: [] }, { modelos: s.modelos }); assert.equal((await base(e.n)).settings.modelos.length, 0);
});
test("recarga: pedir, avisar, voltar atrás e cancelar; encerrar a empresa e desistir", async () => {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades; await e.conta.update({ senhaHash: await guardarSenha(SENHA) }); await lancar({ unidadeId: u.id, por: "", tipo: "recarga", centavos: 100, texto: "Pix", chave: "r1" });
  const r = await fazer(e.n, "chargeTopUp", u.id, 500), ver = async () => (await base(e.n)).company.recargas.find((x) => x.id === r.id); assert.deepEqual([r.valor, r.unit, r.situacao], [500, u.id, "aberta"]);
  await comprovar(r.id); await fazer(e.n, "informTopUp", r.id, true); assert((await ver()).informadaEm); await fazer(e.n, "informTopUp", r.id, false); assert.equal((await ver()).informadaEm, null); await fazer(e.n, "cancelTopUp", r.id); assert.equal((await ver())?.situacao ?? "cancelada", "cancelada");
  const falta = await chamar(e.n)(...["POST", "/empresa/encerramento", { senha: SENHA, confirmacao: "ENCERRAR" }]); assert.equal(typeof falta.situacao, "string"); assert(Array.isArray(falta.pendencias)); assert((await base(e.n)).settings.encerramentoPedidoEm);
  await fazer(e.n, "giveUpClose"); assert(!(await base(e.n)).settings.encerramentoPedidoEm);
});
test("fatura desligada hoje: cobrar e contestar já saem no formato que a API aceita", () => {
  const id = "3f0c1a52-6f0e-4d4e-9a53-0d0f7f1f7a11", corpo = (nome, ...args) => ACOES[nome].send(...args)[2];
  assert(sFaturas.cobrar.body.safeParse(corpo("chargeBill", id, "pix", {})).success); assert(sFaturas.contestar.body.safeParse(corpo("contest", { bill: id, item: { id }, motivo: "horas", texto: "" })).success);
});
