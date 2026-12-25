import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { configAtual } from "../../../src/features/conteudo/conteudo-atual.service.js";
import { fecharFaturas } from "../../../src/features/faturas/fechar-faturas.service.js";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { mesMais } from "../../../src/utils/calendario.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, instante, mesDe } from "../../../src/utils/tempo.js";
import { contaNova, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, somarDias, subir, trocarConteudo } from "../../apoio/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

before(subir); beforeEach(limpar); after(descer);
const hoje = () => diaEm(agora());
const valorDe = async (n, chave) => (await n.get("/v1/equipe/conteudos")).corpo.itens.find((i) => i.chave === chave).valor;
const troca = trocarConteudo;
const voltar = async (n, chave) => n.delete(`/v1/equipe/conteudos/${chave}`, { base: (await n.get(`/v1/equipe/conteudos/${chave}`)).corpo.versao, motivo: "teste" });
const missao = (unidade, extra = {}) => ({ roleId: "caixa", start: 9, hours: 4, seats: 2, unit: unidade.id, days: [somarDias(hoje(), 3)], ...extra });
/** A empresa paga antes: sem saldo, nada é publicado. */
const comSaldo = (u) => M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos: 1_000_000, texto: "Pix", chave: `teste:${u.id}`, em: agora() });
const irParaDia1 = () => adiantar(instante(`${mesMais(mesDe(hoje()), 1)}-01`, 720) - agora());

test("funções: valor novo só na missão nova, função criada, desligada e nunca removida", async () => {
  const { n: equipe } = await novaEquipe(), loja = await novaEmpresa(), [u] = loja.unidades; await comSaldo(u);
  const antiga = await loja.n.post("/v1/empresa/missoes", missao(u));
  assert.equal(antiga.status, 201, JSON.stringify(antiga.corpo));
  const lista = await valorDe(equipe, "funcoes");
  const nova = lista.map((f) => (f.id === "caixa" ? { ...f, centavos: 2500 } : f.id === "limpeza" ? { ...f, ativa: false } : f));
  const r = await troca(equipe, "funcoes", [...nova, { id: "seguranca-loja", nome: "Fiscal de loja", centavos: 2200 }]);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal((await loja.n.post("/v1/empresa/missoes", missao(u, { days: [somarDias(hoje(), 4)] }))).status, 201);
  assert.deepEqual((await M.Missao.findAll({ order: [["dia", "ASC"]] })).map((m) => m.valorHoraCentavos), [2000, 2500]);
  assert.equal((await loja.n.post("/v1/empresa/missoes", missao(u, { roleId: "seguranca-loja" }))).status, 201);
  assert.match((await loja.n.post("/v1/empresa/missoes", missao(u, { roleId: "limpeza" }))).corpo.message, /não recebe missões novas/);
  assert.equal((await loja.n.get("/v1/empresa/missoes?funcao=limpeza")).status, 200);
  const { funcoes } = await configAtual();
  assert.equal(funcoes.length, 16); assert.equal(funcoes.find((f) => f.id === "limpeza").inactive, true); assert.equal(funcoes[0].rate, 25);
  assert.match((await troca(equipe, "funcoes", nova)).corpo.message, /já existe/);
  assert.equal((await troca(equipe, "funcoes", [...nova, { id: "seguranca-loja", nome: "D'água'); DROP", centavos: 2200 }])).status, 400);
  assert.equal((await troca(equipe, "funcoes", [...nova, { id: "seguranca-loja", nome: "Fiscal", centavos: 2200, curso: true }])).corpo.error, "sem-curso");
  assert.equal((await voltar(equipe, "funcoes")).status, 422);
  const quem = await novoAutonomo();
  assert.equal((await quem.n.get("/v1/autonomo/ganhos/extrato?busca=fiscal")).status, 200);
});

test("regras: valem na hora, têm limite, avisam o texto e voltam ao padrão", async () => {
  const { n: equipe } = await novaEquipe(), loja = await novaEmpresa(), quem = await novoAutonomo();
  const regras = await valorDe(equipe, "regras"); await comSaldo(loja.unidades[0]);
  assert.equal((await loja.n.post("/v1/empresa/missoes", missao(loja.unidades[0], { hours: 10 }))).status, 400);
  const r = await troca(equipe, "regras", { ...regras, HORAS_MAX: 10, CANCELA_ATE_H: 30, TOLERANCIA_MIN: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.textosACorrigir, [], "os textos do código acompanham a regra sozinhos");
  assert.equal((await loja.n.post("/v1/empresa/missoes", missao(loja.unidades[0], { hours: 10 }))).status, 201);
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 24, pessoas: [[quem.conta, "reservada"]] });
  const cancela = await quem.n.delete(`/v1/missoes/${m.id}/reserva`);
  assert.match(cancela.corpo.message ?? "", /30 horas/, JSON.stringify(cancela.corpo));
  assert.equal((await configAtual()).regras.CANCEL_UNTIL, 30);
  for (const ruim of [{ CONFIRMA_ATE_H: 20 }, { HORAS_MIN: 9, HORAS_MAX: 4 }, { ADICIONAIS: [10, 20] }, { TAXA_MISSAO_PCT: 90 }, { INVENTADA: 1 }]) assert.equal((await troca(equipe, "regras", { ...regras, ...ruim })).status, 400, JSON.stringify(ruim));
  const volta = await voltar(equipe, "regras");
  assert.deepEqual([volta.status, volta.corpo.textosACorrigir.length, volta.corpo.valor.CANCELA_ATE_H], [200, 0, 2]);
  assert.equal((await loja.n.put("/v1/equipe/conteudos/regras", { base: 1, motivo: "teste", valor: regras })).status, 401);
});

test("a tolerância trocada muda a conta igual no código e no banco", async () => {
  const { n: equipe } = await novaEquipe(), loja = await novaEmpresa(), quem = await novoAutonomo();
  await troca(equipe, "regras", { ...(await valorDe(equipe, "regras")), TOLERANCIA_MIN: 0 });
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -10 });
  await M.Participacao.create({ missaoId: m.id, contaId: quem.conta.id, situacao: "finalizada", entradaEm: m.inicioEm, saidaEm: new Date(m.fimEm - 5 * 6e4) });
  const r = (await equipe.get("/v1/equipe/missoes?quando=encerradas")).corpo.itens[0];
  assert.equal(r.valor, 78.33); // 235 de 240 minutos, a R$ 20
});

test("termos: versão nova pede novo aceite, vale no cadastro e não volta atrás", async () => {
  const { n: equipe } = await novaEquipe(), quem = await novoAutonomo(), antiga = VERSAO_LEGAL; // VERSAO_LEGAL muda junto com a publicação
  await M.Aceite.create({ contaId: quem.conta.id, versao: VERSAO_LEGAL, documentos: ["termos"] });
  assert.equal((await quem.n.get("/v1/termos")).corpo.falta, false);
  const legal = await valorDe(equipe, "legal");
  assert.match((await troca(equipe, "legal", { ...legal, versao: "1.0", minuta: false })).corpo.message, /\[\[/);
  const pronto = JSON.parse(JSON.stringify({ ...legal, versao: "1.0", data: "2 de janeiro de 2027" }).replace(/\[\[([^"[\]]+)\]\]/g, "$1"));
  assert.equal((await troca(equipe, "legal", { ...pronto, versao: VERSAO_LEGAL })).status, 400);
  const r = await troca(equipe, "legal", pronto);
  assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 400));
  const t = (await quem.n.get("/v1/termos")).corpo;
  assert.deepEqual([t.versao, t.falta, t.data], ["1.0", true, "2 de janeiro de 2027"]);
  const velho = await contaNova({ aceite: antiga }), novo = await contaNova({ aceite: "1.0" });
  assert.equal(velho.r.status, 400); assert.equal(novo.r.status, 200, JSON.stringify(novo.r.corpo));
  assert.equal((await voltar(equipe, "legal")).status, 422);
  assert.equal((await configAtual()).legal.versao, "1.0");
});

test("PDF: fatura curta e enorme, comprovante só depois de paga, e cada um vê o seu", async () => {
  const nome = "Supermercado São João da Conceição Irmãos Araújo & Filhos Comércio de Alimentos Limitada 😀".slice(0, 95);
  const loja = await novaEmpresa({ razao: nome, unidades: ["Unidade Nossa Senhora da Conceição do Mato Dentro"] }), quem = await novoAutonomo();
  await adiantar(instante(`${mesMais(mesDe(hoje()), 1)}-10`, 720) - agora());
  for (let i = 0; i < 60; i++) {
    const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30 - i * 2, horas: 1, funcao: "carga", pessoas: [[quem.conta, "presente"]] });
    await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, quem.conta.id), 60, { por: loja.conta.id, acao: "horas" }, t));
  }
  await irParaDia1(); await fecharFaturas();
  const f = await M.Fatura.findOne({ where: { empresaId: loja.empresa.id } });
  const r = await loja.n.get(`/v1/empresa/faturas/${f.id}.pdf`);
  assert.equal(r.status, 200); assert.equal(r.cabecalhos.get("content-type"), "application/pdf");
  assert.equal(r.corpo.subarray(0, 5).toString(), "%PDF-"); assert.match(r.cabecalhos.get("content-disposition"), /fatura-\d{4}-\d\d\.pdf/);
  assert.ok((r.corpo.toString("latin1").match(/\/Type \/Page\b(?!s)/g) || []).length >= 2);
  assert.equal((await loja.n.get(`/v1/empresa/faturas/${f.id}/recibo.pdf`)).status, 422);
  await f.update({ situacao: "paga", pagaEm: agora(), metodo: "pix" });
  const recibo = await loja.n.get(`/v1/empresa/faturas/${f.id}/recibo.pdf`);
  assert.equal(recibo.status, 200);
  if (process.env.PDF_PASTA) { writeFileSync(`${process.env.PDF_PASTA}/fatura.pdf`, r.corpo); writeFileSync(`${process.env.PDF_PASTA}/recibo.pdf`, recibo.corpo); }
  assert.equal((await (await novaEmpresa()).n.get(`/v1/empresa/faturas/${f.id}.pdf`)).status, 404);
  assert.equal((await (await novoGestor(loja.empresa, "gerente")).n.get(`/v1/empresa/faturas/${f.id}.pdf`)).status, 403);
  assert.equal((await loja.n.get(`/v1/empresa/faturas/${f.id}`)).status, 200);
});

test("painel da equipe: vazio não quebra, e com dados os números batem", async () => {
  const { n: equipe } = await novaEquipe();
  const vazio = await equipe.get("/v1/equipe/painel");
  assert.equal(vazio.status, 200, JSON.stringify(vazio.corpo));
  assert.deepEqual([vazio.corpo.missoes.preenchimento, vazio.corpo.missoes.valor, vazio.corpo.porDia, vazio.corpo.filas.horas.quantos], [null, 0, [], 0]);
  const loja = await novaEmpresa(), a = await novoAutonomo({ nome: "José Antônio" }), b = await novoAutonomo();
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -50, pessoas: [[a.conta, "finalizada"], [b.conta, "falta"]] });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -1, pessoas: [[a.conta, "presente", { entradaEm: agora() }]] });
  const proxima = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 30, vagas: 3, pessoas: [[b.conta, "reservada"]] });
  await M.Repasse.create({ contaId: a.conta.id, dia: hoje(), tipo: "semanal", centavos: 5000, taxaCentavos: 0, situacao: "falhou", motivo: "x", idExterno: "teste-1", chaveMascarada: "x" });
  const p = (await equipe.get(`/v1/equipe/painel?ate=${somarDias(hoje(), 5)}`)).corpo;
  assert.deepEqual([p.missoes.publicadas, p.missoes.vagas, p.missoes.reservas, p.missoes.feitas, p.missoes.faltas, p.missoes.presenca, p.missoes.valor], [3, 7, 4, 1, 1, 50, 80]);
  assert.deepEqual([p.hoje.acontecendo, p.hoje.vagasAbertas, p.contas.empresas, p.contas.autonomos, p.filas.pixComFalha.quantos], [1, 2, 1, 2, 1]);
  const lista = async (q) => (await equipe.get(`/v1/equipe/missoes?${q}`)).corpo;
  assert.deepEqual([(await lista("")).total, (await lista("quando=acontecendo")).total, (await lista("quando=encerradas")).total, (await lista("quando=todas&busca=jose+antonio")).total, (await lista("comVaga=true")).itens[0].id], [1, 1, 1, 2, proxima.id]);
  const uma = await lista("quando=todas&limite=1"); assert.deepEqual([uma.itens.length, uma.proximo, uma.total], [1, "1", 3]);
  const d = await equipe.get(`/v1/equipe/missoes/${proxima.id}`);
  assert.equal(d.status, 200); assert.equal(d.corpo.code, undefined); assert.equal(d.corpo.people.length, 1);
  assert.equal((await equipe.get("/v1/equipe/missoes/horas")).status, 200);
  assert.equal((await equipe.get("/v1/equipe/painel?de=2027-02-01&ate=2027-01-01")).status, 400);
  for (const rota of ["painel", "filas", "missoes", `missoes/${proxima.id}`]) assert.equal((await loja.n.get(`/v1/equipe/${rota}`)).status, 401, rota);
});

test("abrir de novo traz só as partes que mudaram", async () => {
  const { n } = await novoAutonomo();
  const tudo = (await n.get("/v1/autonomo/base")).corpo;
  const tem = Object.entries(tudo.partes).map((p) => p.join(":")).join(",");
  const igual = (await n.get(`/v1/autonomo/base?tem=${tem}`)).corpo;
  assert.deepEqual(Object.keys(igual).sort(), ["agora", "parcial", "partes", "versao"]);
  await n.patch("/v1/conta/preferencias", { meta: 450 });
  const depois = (await n.get(`/v1/autonomo/base?tem=${tem}`)).corpo;
  assert.equal(depois.settings.meta, 450); assert.equal(depois.missions, undefined);
  const { agora: _, partes, parcial, ...juntas } = { ...tudo, ...depois };
  const { agora: __, partes: ___, ...certo } = (await n.get("/v1/autonomo/base")).corpo;
  assert.deepEqual(juntas, certo);
  assert.equal((await n.get("/v1/autonomo/base?tem=lixo,,:")).status, 200);
});
