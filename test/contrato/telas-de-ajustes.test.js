/** O que as telas de Configurações, Documentos, LGPD e Ajuda precisavam e a API não dava. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { COOKIES } from "../../src/utils/cookies.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { SENHA, contaNova, descer, entrarComo, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, somarDias, subir } from "../apoio/index.js";
import { VERSAO_LEGAL } from "../../src/config/regras.js";
import { MUDANCAS } from "../../src/config/regras-texto/textos/meta.js";

const HASH = await guardarSenha(SENHA);
const FOTO = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#0a7" } }).jpeg().toBuffer();
const comSenha = async (x) => { await x.conta.update({ senhaHash: HASH }); return x; };
const enviar = async (n, tipo, corpo) => {
  const e = await n.post(`/v1/documentos/${tipo}`, corpo); assert.equal(e.status, 201, JSON.stringify(e.corpo));
  assert.equal((await n.put(e.corpo.enviarPara, FOTO)).status, 200);
  return n.post(`/v1/documentos/${tipo}/confirmar`, { arquivo: e.corpo.id, ...corpo });
};
before(subir); after(descer); beforeEach(limpar);

test("aparelhos: sair do próprio tira o cookie; sair dos outros mantém este", async () => {
  const { n } = await contaNova(); const conta = await M.Conta.findOne();
  const outros = await Promise.all([1, 2, 3].map(() => entrarComo(conta)));
  const alheio = await novoAutonomo();
  const r = await n.delete("/v1/conta/sessoes"); assert.deepEqual([r.status, r.corpo], [200, { encerradas: 3 }]);
  for (const o of outros) assert.equal((await o.get("/v1/acesso/eu")).status, 401);
  assert.equal((await alheio.n.get("/v1/acesso/eu")).status, 200, "a conta dos outros não muda");
  assert.deepEqual((await n.delete("/v1/conta/sessoes")).corpo, { encerradas: 0 });
  const { itens } = (await n.get("/v1/conta/sessoes")).corpo; assert.equal(itens.length, 1); assert.equal(itens[0].atual, true);
  const s = await n.delete(`/v1/conta/sessoes/${itens[0].id}`); assert.equal(s.status, 204);
  assert.match(s.cabecalhos.get("set-cookie"), new RegExp(`${COOKIES.autonomo}=;`));
  assert.equal((await navegador().delete("/v1/conta/sessoes")).status, 401);
});
test("contato: o e-mail e o celular que já são da pessoa não gastam código", async () => {
  const p = await comSenha(await novoAutonomo()); await p.conta.update({ celular: "11900000000" });
  const pedir = (c) => p.n.post("/v1/conta/contato", { senha: SENHA, ...c });
  const a = await pedir({ email: p.conta.email }); assert.deepEqual([a.status, a.corpo.error, a.corpo.campo], [422, "mesmo-contato", "email"]);
  const b = await pedir({ telefone: "(11) 90000-0000" }); assert.deepEqual([b.status, b.corpo.error, b.corpo.campo], [422, "mesmo-contato", "telefone"]);
  assert.equal(await M.Codigo.count(), 0);
  const outro = await novoAutonomo(); assert.equal((await pedir({ email: outro.conta.email })).corpo.error, "email-ocupado");
  assert.equal((await pedir({ telefone: "(11) 98888-7777" })).status, 200);
});
test("antes de excluir: diz o que falta e até quando a conta ficaria inativada, sem mudar nada", async () => {
  const [p, loja, equipe] = [await novoAutonomo(), await novaEmpresa(), await novaEquipe()]; const url = "/v1/conta/excluir";
  assert.deepEqual((await p.n.get(url)).corpo, { pendencias: [], inativada: null });
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], pessoas: [[p.conta, "reservada"]] });
  const r = (await p.n.get(url)).corpo; assert.deepEqual(r.pendencias.map((x) => x.id), ["missao"]); assert.match(r.pendencias[0].texto, /Termine ou cancele/);
  await m.update({ canceladaEm: agora() });
  const ate = somarDias(diaEm(agora()), 7); await M.Suspensao.create({ contaId: p.conta.id, desde: diaEm(agora()), ate, dias: 7, faltas: 1, situacao: "ativa" });
  assert.deepEqual((await p.n.get(url)).corpo, { pendencias: [], inativada: { ate } });
  await p.conta.reload(); assert.equal(p.conta.exclusaoPedidaEm, null);
  await p.conta.update({ situacao: "desativada", motivo: "x" }); assert.deepEqual((await p.n.get(url)).corpo.inativada, { ate: null });
  assert.deepEqual((await loja.n.get(url)).corpo.pendencias.map((x) => x.id)[0], "unico-responsavel");
  assert.deepEqual((await (await novoGestor(loja.empresa, "gerente")).n.get(url)).corpo.pendencias, []);
  assert.equal((await equipe.n.get(url)).status, 403); assert.equal((await navegador().get(url)).status, 401);
});
test("base: prazo do pedido sobre dados e os termos que valem agora", async () => {
  const [p, loja] = [await novoAutonomo(), await novaEmpresa()];
  await p.n.post("/v1/lgpd/pedidos", { tipo: "acesso" }); await p.n.post("/v1/suporte/pedidos", { tipo: "suporte", assunto: "Pagamento", texto: "O Pix não caiu ainda." });
  const s = (await p.n.get("/v1/autonomo/base")).corpo.settings;
  assert.equal(s.pedidos[0].prazo, somarDias(diaEm(agora()), 15)); assert.equal("prazo" in s.chamados[0], false);
  assert.equal(s.termos.versao, VERSAO_LEGAL); assert.deepEqual(s.termos.mudancas.map(([t]) => t), MUDANCAS.autonomo.map(([t]) => t.replace("{e_antecipacao}", "e antecipação")));
  const e = (await loja.n.get("/v1/empresa/base")).corpo.settings; assert.notDeepEqual(e.termos.mudancas, s.termos.mudancas);
});
test("documento recusado é diferente de documento pedido, e um pedido novo começa do zero", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()]; const docPedido = async () => (await p.n.get("/v1/documentos")).corpo.docPedido;
  const pedir = () => equipe.n.post(`/v1/equipe/contas/${p.conta.id}/documentos`, { documento: "endereco", motivo: "Falta o comprovante." });
  await pedir(); assert.equal("recusado" in (await docPedido()), false);
  assert.equal((await enviar(p.n, "endereco")).status, 200); assert.equal("recusado" in (await docPedido()), false);
  const [{ id }] = (await equipe.n.get("/v1/equipe/documentos")).corpo.itens;
  await equipe.n.post(`/v1/equipe/documentos/${id}/decisao`, { decisao: "recusar", motivo: "A imagem não estava legível." });
  const d = await docPedido(); assert.equal(d.recusado, true); assert.equal(d.enviado, diaEm(agora())); assert.equal(d.motivo, "A imagem não estava legível.");
  await enviar(p.n, "endereco"); await equipe.n.post(`/v1/equipe/documentos/${id}/decisao`, { decisao: "aprovar" });
  await pedir(); assert.equal("recusado" in (await docPedido()), false, "pedido novo");
});
test("Enviar outro: troca o que está em análise ou aprovado, e volta para a equipe", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()];
  assert.equal((await enviar(p.n, "endereco")).status, 200);
  assert.equal((await p.n.post("/v1/documentos/endereco")).corpo.error, "em-analise", "sem trocar, continua recusando");
  assert.equal((await enviar(p.n, "endereco", { trocar: true })).status, 200);
  const fila = (await equipe.n.get("/v1/equipe/documentos")).corpo; assert.equal(fila.total, 1); assert.ok(fila.itens[0].arquivo);
  await equipe.n.post(`/v1/equipe/documentos/${fila.itens[0].id}/decisao`, { decisao: "aprovar" });
  assert.equal((await p.n.post("/v1/documentos/endereco")).corpo.error, "ja-aprovado");
  assert.equal((await enviar(p.n, "endereco", { trocar: true })).corpo.state, "analise");
  const loja = await novaEmpresa(); const gerente = await novoGestor(loja.empresa, "gerente");
  assert.equal((await gerente.n.post("/v1/documentos/contrato-social", { trocar: true })).status, 403);
  assert.equal((await p.n.post("/v1/documentos/passaporte", { trocar: true })).status, 404);
  assert.equal((await p.n.post("/v1/documentos/endereco", { trocar: "sim" })).status, 400);
});
test("config diz a versão mais antiga do aplicativo que ainda funciona", async () => {
  assert.match((await navegador().get("/v1/config")).corpo.aplicativo.minima, /^\d+\.\d+\.\d+$/);
});
