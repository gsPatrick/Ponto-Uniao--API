/** Carteira recusada: erro de envio devolve a anterior; suspeita abre um alerta, trava a conta e nunca acusa a pessoa. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { contaEmVerificacao } from "../../../src/features/alertas/alertas.service.js";
import { decidirAlerta, listarAlertas } from "../../../src/features/alertas/alertas-decidir.service.js";
import { decidirCarteira } from "../../../src/features/cursos/carteira-decidir.service.js";
import { funcaoLiberada } from "../../../src/features/cursos/cursos.service.js";
import { copiaAutonomo } from "../../../src/features/lgpd/copia-autonomo.service.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";
import { enviados } from "../../../src/providers/email/index.js";
import { LUGAR, mandarCarteira, novaTurma } from "../../apoio/turmas.js";

const NOTA = "A fonte do nome é diferente do resto.";
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
let minuto = 0;
/** Limpeza não pede curso: serve para trocar a carteira sem abrir outra função. */
const enviar = async (a, funcoes) => { adiantar(++minuto * 6e4); assert.equal((await mandarCarteira(a, funcoes)).status, 200); return (await M.Carteira.findOne({ where: { contaId: a.conta.id, situacao: "analise" } })).id; };
/** Aceita com padaria e, depois, outra na fila com limpeza. */
async function cena() { minuto = 0; const [a, eq] = [await novoAutonomo(), await novaEquipe()], velha = await enviar(a, ["padaria"]); await decidirCarteira(eq.conta, velha, { decisao: "aceitar" }); return { a, eq, velha, nova: await enviar(a, ["limpeza"]) }; }
const livre = (a, f = "padaria") => funcaoLiberada(a.conta.id, f), carteira = async (a) => (await a.n.get("/v1/cursos")).corpo.carteira;
const suspeitar = (c, id = c.nova) => decidirCarteira(c.eq.conta, id, { decisao: "recusar", recusa: "suspeita", nota: NOTA, motivo: "texto que não pode sair" }, "1.1.1.1");
const alerta = async () => (await listarAlertas({ situacao: "aberto" })).itens;
const arquivoAbre = async (a, id) => (await a.n.get(`/v1/arquivos/${(await M.Carteira.findByPk(id)).arquivoId}/conteudo`)).status;

test("erro de envio: a carteira aceita antes volta a valer, com as funções, a data e o arquivo dela", async () => {
  const c = await cena(), { decididaEm } = await M.Carteira.findByPk(c.velha); assert.equal(await livre(c.a), false); assert.equal(await arquivoAbre(c.a, c.velha), 200);
  await decidirCarteira(c.eq.conta, c.nova, { decisao: "recusar", recusa: "ilegivel" }); assert.deepEqual([await livre(c.a), await livre(c.a, "acougue")], [true, false]);
  assert.equal(+(await M.CursoFeito.findOne()).em, +decididaEm); const v = await carteira(c.a); assert.deepEqual([v.situacao, v.voltou, v.suporte, v.liberadas], ["recusada", true, false, ["padaria"]]); assert.match(v.motivo, /Não deu para ler/);
  assert.equal(await contaEmVerificacao(c.a.conta.id), false); assert.equal(await M.Evento.count({ where: { titulo: "O arquivo novo não foi aceito" } }), 1);
  const outra = await enviar(c.a, ["limpeza"]); await decidirCarteira(c.eq.conta, outra, { decisao: "recusar", recusa: "arquivo-errado" }); assert.equal(await livre(c.a), true, "volta quantas vezes for preciso"); assert.equal(await arquivoAbre(c.a, c.velha), 200);
});
test("suspeita: a anterior não volta, a conta fica em verificação e a equipe registra a nota", async () => {
  const c = await cena(); await assert.rejects(decidirCarteira(c.eq.conta, c.nova, { decisao: "recusar", recusa: "suspeita", nota: "curta" }), { code: "nota" }); assert.equal((await M.Carteira.findByPk(c.nova)).situacao, "analise");
  await suspeitar(c); assert.equal(await livre(c.a), false); assert.equal(await contaEmVerificacao(c.a.conta.id), true);
  const [x] = await alerta(); assert.deepEqual([x.origem, x.alvo, x.nota, x.situacao, x.abertoPor, x.regraVersao], ["carteira", c.nova, NOTA, "aberto", c.eq.conta.id, 1]); assert.equal(await M.Auditoria.count({ where: { acao: "alerta.fraude", alvo: c.a.conta.id } }), 1);
  assert.equal((await c.a.n.get("/v1/autonomo/base")).corpo.settings.verificacao, true); assert.equal((await c.a.n.get("/v1/autonomo/ganhos")).status, 200, "o dinheiro continua à vista");
});
test("nada que a pessoa lê fala em fraude, nem mostra a nota ou o motivo interno", async () => {
  const c = await cena(); await suspeitar(c);
  const lido = [...await Promise.all(["/v1/cursos", "/v1/cursos/carteira", "/v1/autonomo/base", "/v1/avisos"].map(async (r) => (await c.a.n.get(r)).corpo)), await copiaAutonomo(c.a.conta), await M.Evento.findAll({ where: { contaId: c.a.conta.id }, raw: true }), enviados.filter((e) => e.para === c.a.conta.email)].map((x) => JSON.stringify(x));
  for (const x of lido) for (const ruim of [/fraud/i, /suspeita/i, /adulterad/i, /A fonte do nome/, /texto que não pode sair/]) assert.doesNotMatch(x, ruim);
  const v = await carteira(c.a); assert.equal(v.suporte, true); assert.match(v.motivo, /Fale com o suporte/); assert.equal((await M.Evento.count({ where: { titulo: "Sua conta está em verificação" } })), 1);
});
test("limpar solta na hora e avisa; a carteira aceita antes volta", async () => {
  const c = await cena(); await suspeitar(c); const [x] = await alerta(); await decidirAlerta(c.eq.conta, x.id, { decisao: "limpar", nota: "Conferimos com a pessoa." }, "1.1.1.1");
  assert.equal(await contaEmVerificacao(c.a.conta.id), false); assert.equal(await livre(c.a), true); const v = await carteira(c.a); assert.deepEqual([v.suporte, v.voltou], [false, true]);
  assert.equal(await M.Evento.count({ where: { titulo: "Verificação concluída" } }), 1); await assert.rejects(decidirAlerta(c.eq.conta, x.id, { decisao: "limpar", nota: "De novo, por engano." }), { code: "ja-decidido" });
});
test("limpar e aceitar no mesmo passo: a carteira nova passa a valer", async () => {
  const c = await cena(); await suspeitar(c); const [x] = await alerta(); await decidirAlerta(c.eq.conta, x.id, { decisao: "limpar", nota: "Era a versão nova do aplicativo.", aceitar: true });
  assert.deepEqual([await livre(c.a), await livre(c.a, "limpeza"), (await carteira(c.a)).situacao], [true, true, "aceita"]);
});
test("aceitar uma carteira que a pessoa já trocou por outra não passa, e nada muda", async () => {
  const c = await cena(); await suspeitar(c); await enviar(c.a, ["limpeza"]); const [x] = await alerta();
  await assert.rejects(decidirAlerta(c.eq.conta, x.id, { decisao: "limpar", nota: "Era tudo verdadeiro.", aceitar: true }), { code: "tem-mais-nova" }); assert.equal(await contaEmVerificacao(c.a.conta.id), true); assert.equal((await alerta()).length, 1);
});
test("dois alertas: limpar um não solta o outro; confirmar mantém a trava e ainda dá para limpar depois", async () => {
  const c = await cena(); await suspeitar(c); await suspeitar(c, await enviar(c.a, ["limpeza"])); const [x, y] = await alerta(), id = c.a.conta.id;
  await decidirAlerta(c.eq.conta, x.id, { decisao: "limpar", nota: "Esta estava certa." }); assert.equal(await contaEmVerificacao(id), true); assert.equal(await livre(c.a), false); assert.equal(await M.Evento.count({ where: { titulo: "Verificação concluída" } }), 0);
  await decidirAlerta(c.eq.conta, y.id, { decisao: "confirmar", nota: "O empregador negou o contrato." }); assert.equal(await contaEmVerificacao(id), true); assert.equal((await M.Conta.findByPk(id)).situacao, "ativa", "desativar é outra decisão");
  await decidirAlerta(c.eq.conta, y.id, { decisao: "limpar", nota: "O empregador corrigiu a resposta." }); assert.equal(await contaEmVerificacao(id), false);
});
test("com a regra em Não, só as funções da carteira fecham; alerta antigo segue a regra de quando foi marcado", async () => {
  const c = await cena(); await trocarRegras({ FRAUDE_BLOQUEIA_CONTA: false }); await c.a.n.post("/v1/cursos/acougue/concluir"); await suspeitar(c);
  assert.deepEqual([await contaEmVerificacao(c.a.conta.id), await livre(c.a), await livre(c.a, "acougue")], [false, false, true]); await trocarRegras({ FRAUDE_BLOQUEIA_CONTA: true }); assert.equal(await contaEmVerificacao(c.a.conta.id), false);
});
test("em verificação, pedir a exclusão só inativa a conta: um cadastro novo não escapa da trava", async () => {
  const c = await cena(), { guardarSenha } = await import("../../../src/utils/cripto.js"), { excluirConta, terminarExclusoes } = await import("../../../src/features/conta-encerrar/excluir.service.js");
  await c.a.conta.update({ senhaHash: await guardarSenha("senha-de-teste-1") }); await suspeitar(c); const t = await novaTurma(c.eq); await c.a.n.post(LUGAR(t.id));
  assert.deepEqual(await excluirConta(c.a.conta, "senha-de-teste-1"), { situacao: "inativada", ate: null }); assert.equal((await M.TurmaInscricao.findOne()).situacao, "cancelada", "o lugar volta");
  await terminarExclusoes(); assert.equal((await M.Conta.findByPk(c.a.conta.id)).excluidaEm, null);
  await decidirAlerta(c.eq.conta, (await alerta())[0].id, { decisao: "limpar", nota: "Conferimos com a pessoa." }); await terminarExclusoes(); assert.ok((await M.Conta.findByPk(c.a.conta.id)).excluidaEm); assert.equal(await M.Alerta.count(), 0);
});
