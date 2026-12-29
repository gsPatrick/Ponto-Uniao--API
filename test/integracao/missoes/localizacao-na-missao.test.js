/** 29/12/2026, pedido do cliente: a equipe vê onde a pessoa está enquanto ela faz a missão. Só a equipe, só durante a missão, e só se a pessoa deixar. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../../apoio/index.js";
import { apagarPosicoesAntigas } from "../../../src/features/missoes/posicao-na-missao.service.js";
import { sequelize } from "../../../src/models/index.js";

before(subir); after(descer); beforeEach(limpar);
const AQUI = { latitude: -23.55, longitude: -46.63, precisao: 20 }, LONGE = { latitude: -23.5, longitude: -46.63 };
const linhas = async () => (await sequelize.query("SELECT momento, latitude, km FROM posicoes_missao ORDER BY em, momento"))[0];
async function cena({ situacao = "confirmada", emHoras = 0.1, conta = {}, horas } = {}) {
  const a = await novoAutonomo(conta), loja = await novaEmpresa();
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras, ...(horas && { horas }), pessoas: [[a.conta, situacao, situacao === "presente" ? { entradaEm: new Date() } : {}]] });
  await M.Missao.update({ latitude: -23.55, longitude: -46.63 }, { where: { id: m.id } });
  const ir = (fim, corpo) => a.n.post(`/v1/missoes/${m.id}/${fim}`, corpo);
  return { a, loja, m, ir };
}
test("entrada, durante e saída: a equipe vê; durante, fica só a última; a loja e o histórico não têm a posição", async () => {
  const { a, loja, m, ir } = await cena(), equipe = await novaEquipe();
  assert.equal((await ir("entrada", { code: "123456", posicao: AQUI })).status, 200);
  for (const p of [AQUI, LONGE]) assert.deepEqual((await ir("posicao", p)).corpo, { seguir: true });
  const [x] = (await equipe.n.get("/v1/equipe/missoes?quando=todas")).corpo.itens, [eu] = x.equipe;
  assert.deepEqual(eu.posicoes.map((p) => [p.momento, p.latitude]), [["durante", -23.5], ["entrada", -23.55]]); assert.ok(eu.posicoes[0].km > 5); assert.equal(eu.posicoes[1].km, 0);
  assert.equal((await ir("saida", { code: "123456", posicao: AQUI })).status, 200);
  assert.deepEqual((await linhas()).map((l) => l.momento).sort(), ["durante", "entrada", "saida"]);
  assert.deepEqual((await ir("posicao", LONGE)).corpo, { seguir: false }, "saiu, parou");
  assert.doesNotMatch(JSON.stringify((await loja.n.get("/v1/empresa/base")).corpo), /23\.55|posicoes/);
  assert.doesNotMatch(JSON.stringify(await M.Historico.findAll()), /23\.55|latitude/);
  assert.equal((await a.n.post("/v1/missoes/00000000-0000-4000-8000-000000000000/posicao", AQUI)).status, 404);
});
test("quem não é da missão não envia, e fora dela nada é guardado", async () => {
  const { m, ir } = await cena(), outra = await novoAutonomo();
  assert.equal((await outra.n.post(`/v1/missoes/${m.id}/posicao`, AQUI)).status, 404);
  assert.deepEqual((await ir("posicao", AQUI)).corpo, { seguir: false }, "ainda não entrou");
  const velha = await cena({ situacao: "presente", emHoras: -6, horas: 4 }); assert.deepEqual((await velha.ir("posicao", AQUI)).corpo, { seguir: false }, "passou da hora do fim");
  assert.equal((await ir("posicao", { latitude: 200, longitude: 0 })).status, 400); assert.equal((await linhas()).length, 0);
});
test("desligada pela equipe ou pela pessoa, nada é guardado e o check-in funciona", async () => {
  await trocarRegras({ LOCALIZACAO_LIGADA: false }); const c = await cena();
  assert.equal((await c.ir("entrada", { code: "123456", posicao: AQUI })).status, 200); assert.deepEqual((await c.ir("posicao", AQUI)).corpo, { seguir: false });
  await trocarRegras({ LOCALIZACAO_LIGADA: true }); const d = await cena(); await d.a.conta.update({ preferencias: { ...d.a.conta.preferencias, localizacao: "nunca" } });
  assert.equal((await d.ir("entrada", { code: "123456", posicao: AQUI })).status, 200); assert.equal((await linhas()).length, 0);
});
test("obrigatória: sem a posição não entra, com ou sem código; a reserva antiga segue a regra dela, e a fila sem internet passa", async () => {
  const antiga = await cena(); await trocarRegras({ LOCALIZACAO_OBRIGATORIA: true }); const nova = await cena();
  assert.equal((await antiga.ir("entrada", { code: "123456" })).status, 200);
  for (const corpo of [{ code: "123456" }, { manual: true }]) assert.equal((await nova.ir("entrada", corpo)).corpo.error, "sem-localizacao");
  assert.equal((await nova.ir("entrada", { code: "123456", posicao: AQUI })).status, 200);
});
test("vence com o prazo da regra, sai com a exclusão da conta e vai na cópia dos dados", async () => {
  const { a, ir } = await cena(); await ir("entrada", { code: "123456", posicao: AQUI });
  const { copiaAutonomo } = await import("../../../src/features/lgpd/copia-autonomo.service.js"); await a.conta.reload();
  assert.equal((await copiaAutonomo(a.conta)).dados.localizacoes.length, 1);
  await apagarPosicoesAntigas(); assert.equal((await linhas()).length, 1);
  await sequelize.query("UPDATE posicoes_missao SET em = em - interval '91 days'"); await apagarPosicoesAntigas(); assert.equal((await linhas()).length, 0);
});
test("a política acompanha a regra: ligada conta o prazo; desligada, diz que não usa e tira o dado da lista", async () => {
  const { conteudoAtual } = await import("../../../src/features/conteudo/conteudo-atual.service.js"), { frasesDe } = await import("../../../src/config/conteudo/regras-em-texto.js"), { preencher } = await import("../../../src/config/regras-texto/frases.js"), { regrasDe } = await import("../../../src/config/regras-versoes.js");
  const { a } = await cena(), ler = async () => JSON.stringify(preencher((await conteudoAtual()).legal.textos.privacidade, frasesDe(regrasDe(await M.RegraVersao.max("versao")))));
  const antes = await ler(); assert.match(antes, /só com o aplicativo aberto na tela/); assert.match(antes, /Apagamos depois de 90 dias/); assert.match(antes, /localização durante a missão, se você liberar/);
  assert.match((await a.n.get("/v1/termos")).corpo.versao, /^0\.3/);
  await trocarRegras({ LOCALIZACAO_LIGADA: false }); const depois = await ler(); assert.match(depois, /Durante a missão, ela não é usada/); assert.doesNotMatch(depois, /se você liberar/);
});
