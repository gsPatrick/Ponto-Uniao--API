/** 25/12/2026: o texto trocava o número da regra, mas não a frase: antecipação desligada e "Sim" na dúvida, "1 dias" no convite, "volta para o saldo" com fatura. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { frasesDe } from "../../src/config/conteudo/regras-em-texto.js";
import { TEXTOS_EMAIL } from "../../src/config/conteudo/emails.js";
import { REGRAS_PADRAO } from "../../src/config/regras.js";
import duvidas from "../../src/config/regras-texto/textos/duvidas.js";
import { MUDANCAS, VERSAO } from "../../src/config/regras-texto/textos/meta.js";
import termos from "../../src/config/regras-texto/textos/termos.js";
import contaPropria from "../../src/config/regras-texto/textos/conta-propria.js";
import { preencher } from "../../src/config/regras-texto/frases.js";
import { sequelize } from "../../src/models/index.js";
import { regrasDe } from "../../src/config/regras-versoes.js";
import { conferirSenha, guardarSenha } from "../../src/utils/cripto.js";
import { montarEmail } from "../../src/utils/email-html.js";
import { descer, limpar, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const config = async () => (await navegador().get("/v1/config")).corpo;
const primeiros = async (chave) => (await sequelize.query("SELECT valor FROM conteudos_versoes WHERE chave = :chave AND inicial ORDER BY versao", { replacements: { chave }, type: sequelize.QueryTypes.SELECT })).map((l) => l.valor);
const publicos = [["trabalhar", undefined], ["empresa", "empresa"]];

test("o texto do banco é o do código, e com as regras de sempre a pessoa lê as mesmas palavras de antes", async () => {
  const [d, l] = [await primeiros("duvidas"), await primeiros("legal")], r = regrasDe(1), nova = l.at(-1), antes = l.at(-2), velha = l.at(-3);
  assert.deepEqual(d.at(-1), duvidas); assert.deepEqual([nova.textos.termos, nova.textos["conta-propria"], nova.mudancas], [termos, contaPropria, MUDANCAS]);
  // Entrou depois, com o prazo de guarda: o que fica quando a empresa encerra.
  const semGuarda = (x) => JSON.parse(JSON.stringify(preencher(x.textos, frasesDe(r))).replace(" Depois que a empresa encerra, ficam só o contrato e a procuração.", ""));
  assert.deepEqual(semGuarda(antes), semGuarda(velha));
  // A 0.3 só troca a localização, na privacidade.
  assert.deepEqual([nova.textos.termos, nova.textos["conta-propria"]], [antes.textos.termos, antes.textos["conta-propria"]]);
  assert.deepEqual(nova.textos.privacidade.sections.filter((x, i) => JSON.stringify(x) !== JSON.stringify(antes.textos.privacidade.sections[i])).map((x) => x.id), ["dados", "sensiveis"]);
  assert.deepEqual(preencher(antes.mudancas.autonomo, frasesDe(r)), preencher(velha.mudancas.autonomo, frasesDe(r))); assert.deepEqual(preencher(antes.mudancas.empresa, frasesDe(r, "empresa")), preencher(velha.mudancas.empresa, frasesDe(r, "empresa")));
  // Mudam a lista de funções, que era digitada, e a frase do feriado, que entrou depois.
  for (const [qual, publico] of publicos) { const ler = (x) => preencher(x[qual], frasesDe(r, publico)).filter((p) => p.q !== "Quais funções posso pedir?").map((p) => ({ ...p, a: p.a.replace(" Se for feriado, cai no próximo dia útil.", "") })); assert.deepEqual(ler(d.at(-1)), ler(d.at(-2)), qual); }
});
test("antecipação, seguro e cursos desligados e fatura ligada: a API serve a frase certa, e a pergunta da parte desligada some", async () => {
  await trocarRegras({ ANTECIPACAO_LIGADA: false, SEGURO_LIGADO: false, FATURA_LIGADA: true, SUSPENSAO_DIAS: [2] });
  const c = await config(), textos = JSON.stringify([c.duvidas, c.legal.textos, c.legal.mudancas.autonomo.slice(-7)]);
  assert.ok(!c.duvidas.trabalhar.some((p) => ["Posso receber antes?", "Tem seguro de acidentes?"].includes(p.q))); assert.equal(c.duvidas.trabalhar.length, duvidas.trabalhar.length - 2);
  assert.doesNotMatch(textos, /Antecipar tem|escolhe missões inteiras|"Sem saldo, a empresa|conforme as faltas|\{[a-z_]+\}/); assert.match(textos, /Na fatura, entram só as horas confirmadas/); assert.match(textos, /São 48 horas por falta/);
});
test("quem aceitou continua lendo o que aceitou, e a parte desligada pede novo aceite", async () => {
  const a = await novoAutonomo(); await a.n.post("/v1/termos/aceite", { versao: VERSAO });
  const aceite = (await a.n.get("/v1/termos")).corpo.aceites[0], ler = async () => JSON.stringify((await a.n.get(`/v1/termos/aceites/${aceite.id}`)).corpo), antes = await ler();
  assert.match(antes, /Antecipar tem uma taxa, hoje de 2%/);
  const v = await trocarRegras({ ANTECIPACAO_LIGADA: false }), t = (await a.n.get("/v1/termos")).corpo;
  assert.deepEqual([t.versao, t.falta, t.mudancas], [`${VERSAO}.${v}`, true, [["Antecipar o Pix", "Antes: ligado. Agora: desligado."]]]); assert.equal(await ler(), antes);
});
test("convite com 1 dia: o e-mail fica no singular, também no texto que a equipe escreveu", () => {
  const ler = (dias, textos) => montarEmail("convite-gestor", { area: "empresa", empresa: "Loja", nome: "Rui", papel: "Gerente", unidade: "Centro", dias, link: "https://a.b/convite?g=1" }, { textos });
  assert.match(ler(7).texto, /vale por 7 dias e/); assert.match(ler(11).texto, /vale por 11 dias e/);
  const da = { ...TEXTOS_EMAIL, "convite-gestor": { ...TEXTOS_EMAIL["convite-gestor"], fim: "Responda em {dias} dias." } };
  for (const t of [ler(1), ler(1, da)]) for (const x of [t.texto, t.html]) { assert.match(x, /1 dia\b/); assert.doesNotMatch(x, /1 dias/); }
});
/** O texto de quem trabalha diz que a pessoa recebe o valor inteiro da missão. Quem destravar a opção precisa escrever o texto novo antes. */
test("enquanto os textos de quem trabalha forem os mesmos, a taxa descontada da pessoa continua travada", async () => {
  const ler = (COBRANCA_TAXA) => JSON.stringify(preencher([termos, contaPropria, duvidas.trabalhar, MUDANCAS.autonomo], frasesDe({ ...REGRAS_PADRAO, COBRANCA_TAXA })));
  if (ler("desconto_trabalhador") !== ler("adicional_empresa")) return;
  const { conta, n } = await novaEquipe({ dono: true }); await conta.update({ senhaHash: await guardarSenha(SENHA) }); const r = await n.post("/v1/equipe/regras", { base: 1, valores: { COBRANCA_TAXA: "desconto_trabalhador" }, motivo: "Teste da trava.", senha: SENHA });
  assert.deepEqual([r.status, r.corpo.error], [422, "nao-liberado"], JSON.stringify(r.corpo));
});
test("recusa da loja: com 1 fica no singular, e entrada só na hora não vira \"0 minutos antes\"", async () => {
  const { conferirForma } = await import("../../src/features/empresa-missoes/forma-da-missao.service.js"), dados = { roleId: "caixa", hours: 9, seats: 1 };
  const recusa = (regras, x = {}) => { try { conferirForma({ ...dados, ...x }, { ...regrasDe(1), ...regras }); return ""; } catch (e) { return e.message; } };
  assert.equal(recusa({ HORAS_MIN: 0.5, HORAS_MAX: 1 }), "A missão vai de 30 minutos a 1 hora."); assert.equal(recusa({ HORAS_MIN: 8, HORAS_MAX: 8 }), "A missão tem 8 horas."); assert.equal(recusa({ VAGAS_MAX: 1 }, { hours: 4, seats: 2 }), "Até 1 pessoa por missão.");
  const e = await novaEmpresa(), a = await novoAutonomo(), liberar = async (emHoras) => { const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras, pessoas: [[a.conta, "confirmada"]] }); return (await e.n.post(`/v1/empresa/missoes/${m.id}/pessoas/${a.conta.id}/entrada`)).corpo.message; };
  assert.equal(await liberar(10), "A entrada abre 30 minutos antes do início."); await trocarRegras({ ENTRADA_ANTES_MIN: 0 }); assert.equal(await liberar(20), "A entrada abre na hora do início.");
});
test("senha guardada em formato inválido: recusa, sem erro interno", async () => {
  for (const ruim of ["x", "", null, "$argon2id$", "$argon2id$v=19$m=19456,t=2,p=1$abc", "$2b$10$abcdefghijklmnopqrstuv"]) assert.equal(await conferirSenha(ruim, SENHA), false, String(ruim));
  const boa = await guardarSenha(SENHA); assert.deepEqual([await conferirSenha(boa, SENHA), await conferirSenha(boa, "outra-senha-1")], [true, false]);
  const { n } = await novaEquipe({ dono: true }), r = await n.post("/v1/equipe/regras", { base: 1, valores: { COBRANCA_TAXA: "desconto_trabalhador" }, motivo: "Teste da senha.", senha: SENHA });
  assert.deepEqual([r.status, r.corpo.error], [422, "senha-incorreta"], JSON.stringify(r.corpo));
});
