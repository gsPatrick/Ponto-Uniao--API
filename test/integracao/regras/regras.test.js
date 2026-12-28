import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { REGRAS_PADRAO } from "../../../src/config/regras.js";
import { CATALOGO } from "../../../src/features/regras/regras.constants.js";
import { publicarRegras, regrasAgora, regrasDe } from "../../../src/features/regras/regras.service.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { regraSql } from "../../../src/utils/regra-sql.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, subir, trocarRegras, trocarConteudo } from "../../apoio/index.js";

const { RegraVersao, sequelize } = M, R = "/v1/equipe/regras";
before(subir); after(descer); beforeEach(limpar);
/** Nome da regra na API → nome no front, lido do arquivo dele. */
const nomesNoFront = async () => { const f = new URL("../../../../Ponto-Uniao--FRONT/lib/ruleList.js", import.meta.url); return new Map(existsSync(f) ? (await import(`data:text/javascript,${encodeURIComponent(readFileSync(f, "utf8"))}`)).RULE_LIST.map((r) => [r.api, r.id]) : []); };
const publicar = (e, base, valores, extra) => e.n.post(R, { base, valores, motivo: "Combinado com o cliente", ...extra });
const equipeComSenha = async () => { const e = await novaEquipe(); await e.conta.update({ senhaHash: await guardarSenha(SENHA) }); return e; };

test("versão 1 tem todos os valores iniciais, e o painel recebe cada regra explicada", async () => {
  const e = await novaEquipe(), r = await e.n.get(R);
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.equal(r.corpo.versao, 1);
  assert.deepEqual(r.corpo.regras.map((x) => x.regra).toSorted(), Object.keys(REGRAS_PADRAO).toSorted());
  for (const x of r.corpo.regras) { assert.deepEqual(x.valor, REGRAS_PADRAO[x.regra]); assert.ok(x.nome && x.explica && x.unidade && x.quando && (x.opcoes || (x.min !== undefined && x.max !== undefined)), x.regra); }
  assert.equal(r.corpo.funcoes.length, 15); assert.deepEqual(r.corpo.receber, { tipo: "", chave: "", titular: "", banco: "", instrucao: "" });
  assert.deepEqual([REGRAS_PADRAO.TAXA_ANTECIPACAO_PCT, REGRAS_PADRAO.REPASSE_DIA_SEMANA, REGRAS_PADRAO.SEGUIDAS_ESCOPO, REGRAS_PADRAO.RECARGA_DIAS], [2, 5, "unidade", 3]);
});
test("cada troca fica no histórico: regra, antes, depois, quem, quando, motivo e versão; salvar várias é uma versão só", async () => {
  const e = await novaEquipe();
  const r = await publicar(e, 1, { TAXA_MISSAO_PCT: 12, CANCELA_ATE_H: 4 });
  assert.equal(r.status, 201, JSON.stringify(r.corpo)); assert.equal(r.corpo.versao, 2); assert.deepEqual(r.corpo.textosACorrigir, []);
  await publicar(e, 2, { TAXA_MISSAO_PCT: 15 }); const volta = await publicar(e, 3, { TAXA_MISSAO_PCT: 10 }); assert.equal(volta.corpo.versao, 4, "voltar a um valor antigo cria versão nova");
  const h = (await e.n.get(`${R}/historico`)).corpo; assert.deepEqual(h.itens.map((v) => v.versao), [4, 3, 2, 1]); assert.equal(h.total, 4);
  const [, , dois] = h.itens; assert.equal(dois.por.nome, e.conta.email); assert.equal(dois.por.id, e.conta.id); assert.equal(dois.motivo, "Combinado com o cliente"); assert.ok(Date.now() - new Date(dois.em) < 60_000);
  assert.deepEqual(dois.mudancas.map((m) => [m.regra, m.antes, m.depois]), [["CANCELA_ATE_H", 2, 4], ["TAXA_MISSAO_PCT", 10, 12]].toSorted((a, b) => dois.mudancas.findIndex((m) => m.regra === a[0]) - dois.mudancas.findIndex((m) => m.regra === b[0])));
  const so = (await e.n.get(`${R}/historico?regra=CANCELA_ATE_H`)).corpo; assert.deepEqual([so.total, so.itens[0].versao, so.itens[0].mudancas.length], [1, 2, 1]);
  assert.equal((await e.n.get(`${R}/historico?limite=1`)).corpo.proximo, "1"); assert.equal((await e.n.get(`${R}/historico?ate=2020-01-01`)).corpo.total, 0); assert.equal((await e.n.get(`${R}/historico?regra=NADA`)).status, 400);
  const v2 = (await e.n.get(`${R}/versoes/2`)).corpo; assert.deepEqual([v2.valores.TAXA_MISSAO_PCT, v2.valores.CANCELA_ATE_H, v2.valores.RESERVA_DIAS], [12, 4, 5]); assert.equal((await e.n.get(`${R}/versoes/99`)).status, 404);
  const taxa = (await e.n.get(R)).corpo.regras.find((x) => x.regra === "TAXA_MISSAO_PCT"); assert.equal(taxa.desde.versao, 4);
  assert.equal(await M.Auditoria.count({ where: { acao: "regras.publicar" } }), 3);
});
test("versão publicada não muda, não some e a tabela não esvazia", async () => {
  await trocarRegras({ RESERVA_DIAS: 9 });
  for (const s of ["UPDATE regras_versoes SET motivo = 'x'", "DELETE FROM regras_versoes WHERE versao = 2", "TRUNCATE regras_versoes CASCADE"]) await assert.rejects(sequelize.query(s), /não muda nem some/, s);
  assert.equal(regrasDe(1).RESERVA_DIAS, 5); assert.equal(regrasDe(2).RESERVA_DIAS, 9); assert.throws(() => { regrasDe(1).RESERVA_DIAS = 7; }); assert.throws(() => regrasDe(undefined), /regraVersao/); assert.throws(() => regrasDe(77), /77/);
});
test("registro lido por um model traz as regras dele, também dentro de outro; e em SQL cada linha usa a sua", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(); const dados = { empresa: loja.empresa, unidade: loja.unidades[0] };
  await novaMissao({ ...dados, pessoas: [[a.conta, "reservada"]] }); await trocarRegras({ CONFIRMA_ATE_H: 3, SEGUIDAS_ESCOPO: "empresa", FATURA_LIGADA: true }); await novaMissao({ ...dados, pessoas: [[a.conta, "reservada"]] });
  const { esquecerVersoes } = await import("../../../src/config/regras-versoes.js"); esquecerVersoes();
  const ms = await M.Missao.findAll({ include: { model: M.Participacao, as: "participacoes" }, order: [["criadoEm", "ASC"]] });
  assert.deepEqual(ms.map((m) => regrasDe(m.participacoes[0].regraVersao).CONFIRMA_ATE_H), [2, 3]);
  const [linhas] = await sequelize.query(`SELECT ${regraSql("CONFIRMA_ATE_H", "p.regra_versao", "m.funcao")}::int AS h, ${regraSql("SEGUIDAS_ESCOPO", "p.regra_versao")} AS escopo, ${regraSql("FATURA_LIGADA", "p.regra_versao")} AS fatura FROM participacoes p JOIN missoes m ON m.id = p.missao_id ORDER BY p.criado_em`);
  assert.deepEqual(linhas, [{ h: 2, escopo: "unidade", fatura: false }, { h: 3, escopo: "empresa", fatura: true }]); assert.throws(() => regraSql("SUSPENSAO_DIAS", "p.x", "m.funcao")); assert.throws(() => regraSql("CONFIRMA_ATE_H", "1; DROP", "m.funcao"));
});
test("dados para receber: senha de novo, chave escondida no histórico e inteira só para a equipe", async () => {
  const e = await equipeComSenha(), RECEBER = { chave: "financeiro@pontouniao.com", titular: "Ponto União Ltda" };
  assert.equal((await publicar(e, 1, { RECEBER })).corpo.error, "pede-senha"); assert.equal((await publicar(e, 1, { RECEBER }, { senha: "errada" })).corpo.error, "senha-incorreta"); assert.equal(await RegraVersao.count(), 1);
  const r = await publicar(e, 1, { RECEBER }, { senha: SENHA }); assert.equal(r.status, 201, JSON.stringify(r.corpo)); assert.ok(!JSON.stringify(r.corpo).includes("financeiro@"));
  const tudo = (await e.n.get(R)).corpo; assert.deepEqual(tudo.receber, { ...RECEBER, tipo: "", banco: "", instrucao: "" });
  const h = (await e.n.get(`${R}/historico?regra=RECEBER`)).corpo; assert.deepEqual(h.itens[0].mudancas.map((m) => [m.item, m.antes, m.depois]), [["chave", "", "fi•••@pontouniao.com"], ["titular", "", "Ponto União Ltda"]].toSorted((a, b) => h.itens[0].mudancas.findIndex((m) => m.item === a[0]) - h.itens[0].mudancas.findIndex((m) => m.item === b[0])));
  assert.ok(!JSON.stringify((await e.n.get(`${R}/versoes/2`)).corpo).includes("financeiro@")); assert.equal((await regrasAgora()).valores.RECEBER.chave, RECEBER.chave);
  assert.ok(!JSON.stringify(await M.Auditoria.findAll({ where: { acao: "regras.publicar" }, raw: true })).includes("financeiro@"));
  assert.equal((await publicar(e, 2, { RECEBER, RESERVA_DIAS: 6 })).status, 201, "sem mexer nos dados, não pede senha");
  assert.equal((await publicar(e, 3, { RECEBER: { chave: "" } }, { senha: SENHA })).status, 201, "esvaziar pode");
  const config = (await navegador().get("/v1/config")).corpo; assert.ok(!/financeiro|RECEBER|COMPANY_FEE|TAXA_MISSAO/.test(JSON.stringify(config.regras)));
});
test("limites, conferências cruzadas e zero que desliga", async () => {
  const e = await novaEquipe();
  for (const ruim of [{ CONFIRMA_ATE_H: 12 }, { HORAS_MIN: 9 }, { ADICIONAIS: [10, 20] }, { TAXA_MISSAO_PCT: 90 }, { TAXA_MISSAO_PCT: "10" }, { INVENTADA: 1 }, {}, { SEGUIDAS_ESCOPO: "cidade" }, { REPASSE_DIA_SEMANA: 7 }, { SUSPENSAO_DIAS: [] }, { RECARGA_MIN: 10_000, RECARGA_MAX: 100 }, { FUNCOES: [] }, { EXTRA_MAX_H: 1.3 }]) assert.equal((await publicar(e, 1, ruim)).status, 400, JSON.stringify(ruim));
  assert.equal((await e.n.post(R, { base: 1, valores: { RESERVA_DIAS: 6 } })).status, 400, "sem motivo"); assert.equal((await publicar(e, 1, { RESERVA_DIAS: 5 })).corpo.error, "nada-mudou"); assert.equal((await publicar(e, 5, { RESERVA_DIAS: 6 })).status, 400);
  assert.equal((await publicar(e, 1, { SEGUIDAS_MAX: 0, SUSPENSAO_SEM_CONFIRMAR_H: 0, TAXA_ANTECIPACAO_PCT: 1.85, NOTAS_MINIMAS: [0, 4.1, 4.7] })).status, 201);
  assert.equal(await RegraVersao.count(), 2);
});
test("prévia mostra sem gravar, e diz o que outra pessoa mudou no meio", async () => {
  const e = await novaEquipe(), loja = await novaEmpresa(); await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0] }); await trocarRegras({ RESERVA_DIAS: 8 });
  const r = (await e.n.post(`${R}/previa`, { base: 1, valores: { CONFIRMA_DE_H: 24 } })).corpo;
  assert.deepEqual(r.mudancas.map((m) => [m.regra, m.antes, m.depois]), [["CONFIRMA_DE_H", 12, 24]]); assert.match(r.mudancas[0].quando, /reservas feitas depois/); assert.deepEqual(r.mudouNoMeio.map((m) => m.regra), ["RESERVA_DIAS"]); assert.equal(r.continuam.missoes, 1); assert.equal(await RegraVersao.count(), 2);
});
test("cada público vê só as dele, sem quem trocou; o autônomo nunca vê a taxa da empresa", async () => {
  const quem = await novoAutonomo(), loja = await novaEmpresa(); await trocarRegras({ TAXA_MISSAO_PCT: 13 }); await trocarRegras({ CANCELA_ATE_H: 5, TAXA_ANTECIPACAO_PCT: 3 });
  const a = (await quem.n.get("/v1/regras")).corpo, b = (await loja.n.get("/v1/regras")).corpo;
  assert.ok(!/TAXA_MISSAO|SALDO_BAIXO|RECEBER|"por"|motivo/.test(JSON.stringify(a))); assert.deepEqual(a.mudancas.map((v) => v.versao), [3]); assert.ok(a.atualizadaEm);
  assert.ok(!/TAXA_ANTECIPACAO|RECEBER/.test(JSON.stringify(b))); assert.deepEqual(b.mudancas.map((v) => v.versao), [3, 2]);
  const antiga = (await quem.n.get("/v1/regras/1")).corpo; assert.equal(antiga.regras.find((x) => x.regra === "CANCELA_ATE_H").valor, 2); assert.equal((await quem.n.get("/v1/regras/50")).status, 404); assert.equal((await navegador().get("/v1/regras")).status, 401);
  for (const x of [quem, loja]) for (const rota of ["", "/historico", "/versoes/1"]) assert.equal((await x.n.get(R + rota)).status, 401);
  assert.equal((await loja.n.post(R, { base: 3, valores: { RESERVA_DIAS: 6 }, motivo: "eu mesmo" })).status, 401);
});
test("erro no meio de publicar não deixa versão pela metade", async () => {
  await assert.rejects(publicarRegras({ id: "não é uuid", email: "x" }, { valores: { RESERVA_DIAS: 6 }, motivo: "erro" })); assert.equal(await RegraVersao.count(), 1); assert.equal((await regrasAgora()).versao, 1);
});
test("validade do convite: tem nome e limites no painel, e a troca vira versão nova com o antigo guardado", async () => {
  const e = await novaEquipe(), regra = (r) => r.corpo.regras.find((x) => x.regra === "CONVITE_DIAS");
  const antes = regra(await e.n.get(R)); assert.deepEqual([antes.nome, antes.valor, antes.min, antes.max, antes.unidade, antes.definir], ["Validade do convite", 7, 1, 30, "dias", true]);
  assert.equal((await e.n.post(R, { base: 1, valores: { CONVITE_DIAS: 31 }, motivo: "Combinado com o cliente" })).status, 400);
  assert.equal((await e.n.post(R, { base: 1, valores: { CONVITE_DIAS: 9 }, motivo: "Combinado com o cliente" })).status, 201);
  assert.deepEqual([regrasDe(1).CONVITE_DIAS, (await regrasAgora()).valores.CONVITE_DIAS], [7, 9]);
});
test("prazo para desfazer falta: 48 horas, de 1 a 168; quem já reservou fica com o prazo de quando reservou", async () => {
  const e = await novaEquipe(), pessoa = await novoAutonomo(), loja = await novaEmpresa(), unidade = loja.unidades[0];
  const regra = (await e.n.get(R)).corpo.regras.find((x) => x.regra === "FALTA_DESFAZER_H");
  assert.deepEqual([regra.valor, regra.min, regra.max, regra.unidade, regra.grupo, regra.definir], [48, 1, 168, "h", "faltas", false]);
  for (const v of [0, 169, 1.5]) assert.equal((await publicar(e, 1, { FALTA_DESFAZER_H: v })).status, 400, String(v));
  const reserva = async () => { await novaMissao({ empresa: loja.empresa, unidade, pessoas: [[pessoa.conta, "reservada"]] }); };
  await reserva(); assert.equal((await publicar(e, 1, { FALTA_DESFAZER_H: 24 })).status, 201); await reserva();
  const ps = await M.Participacao.findAll({ order: [["regraVersao", "ASC"]] });
  assert.deepEqual(ps.map((p) => regrasDe(p.regraVersao).FALTA_DESFAZER_H), [48, 24]);
});
/** Antes a API mandava corrigir textos que já acompanhavam a regra sozinhos, a cada troca. 25/12/2026. */
test("textos a corrigir: só o que a equipe reescreveu com o número à mão", async () => {
  const e = await novaEquipe();
  const { valor } = (await e.n.get("/v1/equipe/conteudos")).corpo.itens.find((i) => i.chave === "duvidas");
  const onde = async (valores) => (await e.n.post(`${R}/previa`, { valores })).corpo.textosACorrigir;
  assert.deepEqual(await onde({ CANCELA_ATE_H: 4, RESERVA_DIAS: 9 }), []);
  const aMao = JSON.parse(JSON.stringify(valor).replaceAll("{cancelar_ate}", "até 2 horas antes do início"));
  assert.equal((await trocarConteudo(e.n, "duvidas", aMao)).status, 200);
  assert.deepEqual(await onde({ CANCELA_ATE_H: 4, RESERVA_DIAS: 9 }), [{ regra: "CANCELA_ATE_H", onde: ["duvidas"] }]);
  assert.equal((await trocarConteudo(e.n, "duvidas", valor)).status, 200); assert.deepEqual(await onde({ CANCELA_ATE_H: 4 }), []);
});
test("regra criada depois: versão gravada sem ela devolve o valor inicial, e só a nova leva o trocado", async () => {
  const e = await novaEquipe(), pessoa = await novoAutonomo(), { TURMA_LUGARES, TURMA_CANCELA_ATE_H, ...semTurma } = REGRAS_PADRAO;
  await RegraVersao.create({ versao: 2, valores: semTurma, mudancas: [], motivo: "de antes das turmas", porNome: "", em: new Date() });
  assert.deepEqual([(await regrasAgora()).valores.TURMA_LUGARES, regrasDe(2).TURMA_CANCELA_ATE_H], [20, 24]);
  assert.equal((await publicar(e, 2, { TURMA_LUGARES: 0 })).status, 400); assert.equal((await publicar(e, 2, { TURMA_CANCELA_ATE_H: 169 })).status, 400);
  assert.equal((await publicar(e, 2, { TURMA_LUGARES: 12, TURMA_CANCELA_ATE_H: 0 })).status, 201);
  assert.deepEqual([2, 3].map((v) => [regrasDe(v).TURMA_LUGARES, regrasDe(v).TURMA_CANCELA_ATE_H]), [[20, 24], [12, 0]]);
  const vistas = (await pessoa.n.get("/v1/regras")).corpo.regras.map((r) => r.regra); assert.deepEqual([vistas.includes("TURMA_CANCELA_ATE_H"), vistas.includes("TURMA_LUGARES")], [true, false]);
});
test("suspeita de fraude: começa em Sim, só a equipe vê, e o alerta antigo segue a regra de quando foi marcado", async () => {
  const e = await novaEquipe(), pessoa = await novoAutonomo(), loja = await novaEmpresa();
  for (const [i, regra] of ["FRAUDE_BLOQUEIA_CONTA", "FRAUDE_BLOQUEIA_EMPRESA"].entries()) {
    const nela = (await e.n.get(R)).corpo.regras.find((x) => x.regra === regra); assert.deepEqual([nela.valor, nela.opcoes, nela.grupo, nela.publico, nela.definir], [true, [true, false], "contas", [], false]);
    assert.equal((await publicar(e, i + 1, { [regra]: "sim" })).status, 400); assert.equal((await publicar(e, i + 1, { [regra]: false })).status, 201);
    assert.deepEqual([regrasDe(1)[regra], (await regrasAgora()).valores[regra]], [true, false]);
    assert.match(JSON.stringify((await e.n.get(`${R}/historico`)).corpo), new RegExp(regra));
  }
  for (const n of [pessoa.n, loja.n]) for (const rota of ["/v1/regras", "/v1/regras/1", "/v1/regras/2", "/v1/config"]) { const r = await n.get(rota); assert.equal(r.status, 200, rota); assert.doesNotMatch(JSON.stringify(r.corpo), /FRAUDE?_BL|bloqueia reservas|VERIFICACAO_ENTRA|CHECKING_JOINS/i, rota); }
});
test("quem vê o quê: nenhuma regra só da equipe sai para o público, e cada lado só recebe as dele", async () => {
  const pessoa = await novoAutonomo(), loja = await novaEmpresa(); await trocarRegras(Object.fromEntries(Object.entries(REGRAS_PADRAO).filter(([k, v]) => typeof v === "boolean" && k !== "CURSOS_LIGADOS").map(([k, v]) => [k, !v]))); await trocarRegras({ TAXA_MISSAO_PCT: 13.37 });
  const telas = { autonomo: pessoa.n, empresa: loja.n }, rotas = ["/v1/regras", "/v1/regras/1", "/v1/regras/2", "/v1/regras/3"];
  for (const [publico, n] of Object.entries(telas)) for (const rota of rotas) {
    const r = await n.get(rota), texto = JSON.stringify(r.corpo); assert.equal(r.status, 200, rota);
    for (const [regra, c] of Object.entries(CATALOGO)) assert.equal(!c.publico.includes(publico) && (texto.includes(`"${regra}"`) || texto.includes(`"${c.nome}"`)), false, `${regra} em ${rota} para ${publico}`);
  }
  // O conteúdo geral é igual para todos, com ou sem conta: nele não entra regra só da equipe, fora as partes ligadas, nem o número da taxa da empresa.
  const { regras } = (await navegador().get("/v1/config")).corpo, naTela = await nomesNoFront(), soEquipe = Object.keys(CATALOGO).filter((k) => !CATALOGO[k].publico.length && CATALOGO[k].grupo !== "modulos"); assert.ok(soEquipe.length >= 4);
  for (const k of [...soEquipe, "TAXA_MISSAO_PCT"]) assert.equal(naTela.get(k) in regras || k in regras, false, k); assert.doesNotMatch(JSON.stringify(regras), /13[.,]37/);
});
