import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { apoioBase } from "../../../src/features/suporte/apoio-base.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { CPF, SENHA, contarConsultas, descer, entrarComo, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, somarDias, subir, trocarRegras } from "../../apoio/index.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { ler } from "../../../src/providers/armazenamento/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

const HASH = await guardarSenha(SENHA);
const FOTO = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#0a7" } }).jpeg().toBuffer();
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
const PEDIDO = { tipo: "suporte", assunto: "Pagamento", texto: "O meu Pix não caiu ainda." };
const EXCLUIR = { senha: SENHA, confirmacao: " excluir " };
const chave = (k) => ({ "idempotency-key": k });
const comSenha = async (x) => { await x.conta.update({ senhaHash: HASH }); return x; };
const consultas = async (fn) => (await contarConsultas(fn))[1];
const arquivo = async (n, conta, papel) => { const { prepararEnvio } = await import("../../../src/features/arquivos/arquivos.service.js"); const e = await prepararEnvio(conta.id, papel); assert.equal((await n.put(e.enviarPara, FOTO)).status, 200); return e.id; };

before(subir); after(descer); beforeEach(async () => { await limpar(); await trocarRegras({ COMUNIDADE_LIGADA: true }); }); // começa desligada, e aqui se mandam dicas

test("suporte: pedido, resposta da equipe, encerrar, reabrir e apagar", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()];
  const r = await p.n.post("/v1/suporte/pedidos", PEDIDO, chave("s1")); assert.equal(r.status, 201);
  assert.equal((await p.n.post("/v1/suporte/pedidos", PEDIDO, chave("s1"))).corpo.id, r.corpo.id); assert.equal(await M.Pedido.count(), 1);
  const { id } = r.corpo;
  assert.deepEqual({ ...r.corpo, id: 0 }, { id: 0, ...PEDIDO, onde: "", data: diaEm(new Date()), situacao: "enviado", conversa: [] });
  assert.equal((await p.n.delete(`/v1/suporte/pedidos/${id}`)).corpo.error, "aberto");
  assert.equal((await equipe.n.get("/v1/equipe/pedidos?grupo=suporte")).corpo.itens[0].de.nome, p.autonomo.nome);
  assert.equal((await equipe.n.patch(`/v1/equipe/pedidos/${id}`, { situacao: "atendimento" })).corpo.situacao, "atendimento");
  const segredo = "Vimos aqui: faltava a chave.";
  assert.equal((await equipe.n.post(`/v1/equipe/pedidos/${id}/mensagens`, { texto: segredo })).corpo.situacao, "respondido");
  const avisos = await M.Evento.findAll({ where: { contaId: p.conta.id } }); assert.equal(avisos.length, 2); assert.ok(!JSON.stringify(avisos).includes(segredo));
  const conversa = (await p.n.post(`/v1/suporte/pedidos/${id}/mensagens`, { texto: "Obrigada!" })).corpo;
  assert.equal(conversa.situacao, "enviado"); assert.deepEqual(conversa.conversa.map((m) => m.de), ["suporte", "voce"]); assert.match(conversa.conversa[0].em, /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
  assert.equal((await p.n.patch(`/v1/suporte/pedidos/${id}`, { situacao: "encerrado" })).corpo.situacao, "encerrado");
  assert.equal((await p.n.post(`/v1/suporte/pedidos/${id}/mensagens`, { texto: "oi" })).status, 422); assert.equal((await equipe.n.post(`/v1/equipe/pedidos/${id}/mensagens`, { texto: "oi" })).status, 422);
  assert.equal((await p.n.patch(`/v1/suporte/pedidos/${id}`, { situacao: "reaberto" })).corpo.situacao, "respondido");
  await p.n.patch(`/v1/suporte/pedidos/${id}`, { situacao: "encerrado" }); assert.equal((await p.n.delete(`/v1/suporte/pedidos/${id}`)).status, 204);
  assert.equal((await p.n.get("/v1/suporte/pedidos")).corpo.total, 0); assert.equal(await M.Pedido.count(), 1, "a equipe guarda");
  assert.ok(await M.Auditoria.count({ where: { acao: "pedido.responder" } }));
});
test("suporte: o que é recusado, e de quem é cada conversa", async () => {
  const [a, b, loja, outra, equipe] = [await novoAutonomo(), await novoAutonomo(), await novaEmpresa({ unidades: ["Centro", "Sul"] }), await novaEmpresa(), await novaEquipe()];
  for (const x of [{ ...PEDIDO, texto: "curto" }, { ...PEDIDO, texto: "x".repeat(801) }, { ...PEDIDO, assunto: "Fatura" }, { ...PEDIDO, tipo: "revisao" }, { ...PEDIDO, extra: 1 }]) assert.equal((await a.n.post("/v1/suporte/pedidos", x)).status, 400);
  const { id } = (await a.n.post("/v1/suporte/pedidos", PEDIDO)).corpo;
  for (const n of [b.n, loja.n]) { assert.equal((await n.post(`/v1/suporte/pedidos/${id}/mensagens`, { texto: "oi" })).status, 404); assert.equal((await n.patch(`/v1/suporte/pedidos/${id}`, { situacao: "encerrado" })).status, 404); }
  assert.equal((await a.n.get("/v1/equipe/pedidos")).status, 401); assert.equal((await navegador().get("/v1/suporte/pedidos")).status, 401); assert.equal((await equipe.n.get("/v1/suporte/pedidos")).status, 403);
  const gerente = await novoGestor(loja.empresa, "gerente", loja.unidades[0].id);
  const doDono = (await loja.n.post("/v1/suporte/pedidos", { ...PEDIDO, assunto: "Pagamento" })).corpo.id;
  assert.equal((await gerente.n.get("/v1/suporte/pedidos")).corpo.itens[0].id, doDono, "a conversa é da empresa"); assert.equal((await outra.n.get("/v1/suporte/pedidos")).corpo.total, 0);
  // LGPD é de quem pediu.
  const meu = (await gerente.n.post("/v1/lgpd/pedidos", { tipo: "acesso" })).corpo.id; assert.equal((await loja.n.get("/v1/lgpd/pedidos")).corpo.total, 0); assert.equal((await loja.n.delete(`/v1/lgpd/pedidos/${meu}`)).status, 404);
});
test("suporte: centenas de pedidos com conversa, mesmas consultas para 1 ou 100", async () => {
  const { n, conta } = await novoAutonomo();
  const ps = await M.Pedido.bulkCreate(Array.from({ length: 300 }, (_, i) => ({ contaId: conta.id, grupo: "suporte", onde: "", dados: {}, ...PEDIDO, situacao: i % 3 ? "enviado" : "encerrado" })));
  await M.Mensagem.bulkCreate(ps.flatMap((p) => [0, 1].map((i) => ({ pedidoId: p.id, de: i ? "suporte" : "voce", texto: `m${i}` }))));
  const [um, cem] = [await consultas(() => n.get("/v1/suporte/pedidos?limite=1")), await consultas(() => n.get("/v1/suporte/pedidos?limite=100"))]; assert.equal(um, cem);
  const ids = new Set(); let cursor = "0"; const ordem = [];
  while (cursor !== null) { const r = (await n.get(`/v1/suporte/pedidos?limite=100&cursor=${cursor}`)).corpo; r.itens.forEach((p) => { ids.add(p.id); ordem.push(p.situacao); assert.equal(p.conversa.length, 2); }); cursor = r.proximo; }
  assert.equal(ids.size, 300); assert.ok(ordem.lastIndexOf("enviado") < ordem.indexOf("encerrado"), "abertos primeiro");
  assert.equal((await n.get("/v1/suporte/pedidos?situacao=encerrados")).corpo.total, 100);
  const equipe = await novaEquipe(); assert.equal(await consultas(() => equipe.n.get("/v1/equipe/pedidos?limite=1")), await consultas(() => equipe.n.get("/v1/equipe/pedidos?limite=100")));
});
test("seguro: texto montado, missão no período coberto, dia futuro e retirar", async () => {
  const [p, outro, loja] = [await novoAutonomo(), await novoAutonomo(), await novaEmpresa()];
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -3, pessoas: [[p.conta, "presente"]] });
  const longe = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 30, pessoas: [[p.conta, "reservada"]] });
  const s = (await p.n.get("/v1/seguro")).corpo; assert.equal(s.valendo, false); assert.deepEqual(s.missoes.map((x) => x.id), [m.id]); assert.equal(s.horas, 2);
  const hoje = diaEm(new Date()), corpo = { missao: m.id, lugar: "caminho", dia: hoje, texto: "Escorreguei na calçada." };
  const r = await p.n.post("/v1/seguro/pedidos", corpo); assert.equal(r.status, 201);
  assert.ok(r.corpo.texto.startsWith(`No caminho, em ${hoje.slice(8)}/${hoje.slice(5, 7)}. Operador de caixa, ${loja.empresa.nome}, `)); assert.ok(r.corpo.texto.endsWith(". Escorreguei na calçada.")); assert.deepEqual(r.corpo.dados, corpo); assert.equal(r.corpo.tipo, "seguro");
  assert.equal((await p.n.post("/v1/seguro/pedidos", { ...corpo, missao: null, lugar: "loja" })).corpo.texto, `Na loja, em ${hoje.slice(8)}/${hoje.slice(5, 7)}. Escorreguei na calçada.`);
  assert.equal((await p.n.post("/v1/seguro/pedidos", { ...corpo, dia: somarDias(hoje, 1) })).corpo.campo, "dia"); assert.equal((await p.n.post("/v1/seguro/pedidos", { ...corpo, missao: longe.id })).status, 404);
  assert.equal((await outro.n.post("/v1/seguro/pedidos", corpo)).status, 404); assert.equal((await loja.n.get("/v1/seguro")).status, 401);
  assert.equal((await p.n.get("/v1/suporte/pedidos")).corpo.total, 2, "aparece em Ajuda"); assert.equal((await outro.n.delete(`/v1/seguro/pedidos/${r.corpo.id}`)).status, 404);
  assert.equal((await p.n.delete(`/v1/seguro/pedidos/${r.corpo.id}`)).status, 204); assert.equal((await p.n.get("/v1/seguro")).corpo.pedidos.length, 1);
});
test("camiseta: pedir, cancelar só no começo, etapas em ordem e outro pedido", async () => {
  await trocarRegras({ CAMISETA_VALOR: 0 });
  const [p, equipe] = [await novoAutonomo({ endereco: "" }), await novaEquipe()]; const url = "/v1/autonomo/camiseta", P = { tamanho: "M", modo: "retirada" };
  assert.equal((await p.n.get(url)).corpo.camiseta, null); assert.equal((await p.n.post(url, { tamanho: "XXL", modo: "retirada" })).status, 400); assert.equal((await p.n.post(url, { ...P, modo: "entrega" })).corpo.error, "sem-endereco");
  const dois = await Promise.all([p.n.post(url, P), p.n.post(url, P)]); assert.deepEqual(dois.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await p.n.delete(url)).status, 204); assert.equal((await p.n.get(url)).corpo.camiseta, null); assert.equal((await p.n.post(url, P)).status, 201);
  const { id } = (await equipe.n.get("/v1/equipe/camisetas")).corpo.itens[0];
  assert.equal((await equipe.n.patch(`/v1/equipe/camisetas/${id}`, { estado: "pronta" })).corpo.error, "etapa");
  assert.equal((await equipe.n.patch(`/v1/equipe/camisetas/${id}`, { estado: "separada" })).status, 200); assert.equal((await p.n.delete(url)).corpo.error, "ja-separada");
  for (const estado of ["pronta", "entregue"]) assert.equal((await equipe.n.patch(`/v1/equipe/camisetas/${id}`, { estado })).status, 200);
  assert.equal(await M.Evento.count({ where: { contaId: p.conta.id } }), 3); assert.equal((await p.n.get(url)).corpo.camiseta.estado, "entregue");
  assert.equal((await p.n.post(url, { ...P, tamanho: "G" })).corpo.camiseta.tamanho, "G"); assert.equal(await M.Auditoria.count({ where: { acao: "camiseta.concluida" } }), 1);
  assert.equal((await (await novaEmpresa()).n.get(url)).status, 401);
});
test("camiseta recusada: com motivo, avisa, e a pessoa pede de novo", async () => {
  await trocarRegras({ CAMISETA_VALOR: 0 });
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()]; const url = "/v1/autonomo/camiseta", P = { tamanho: "GG", modo: "retirada" }; const motivo = "O tamanho GG acabou. Peça outro.";
  await p.n.post(url, P); const daEquipe = `/v1/equipe/camisetas/${(await equipe.n.get("/v1/equipe/camisetas")).corpo.itens[0].id}`;
  assert.equal((await equipe.n.patch(daEquipe, { estado: "recusada" })).status, 400, "sem motivo não vai");
  assert.equal((await equipe.n.patch(daEquipe, { estado: "separada", motivo })).status, 400); await equipe.n.patch(daEquipe, { estado: "separada" });
  assert.deepEqual([(await equipe.n.patch(daEquipe, { estado: "recusada", motivo })).status, (await equipe.n.patch(daEquipe, { estado: "recusada", motivo })).corpo.error], [200, "etapa"]);
  const c = (await p.n.get(url)).corpo.camiseta; assert.deepEqual([c.estado, c.motivo], ["recusada", motivo]); assert.equal((await equipe.n.get("/v1/equipe/camisetas?estado=recusada")).corpo.total, 1);
  const nova = await p.n.post(url, { ...P, tamanho: "G" }); assert.deepEqual([nova.status, nova.corpo.camiseta.estado, "motivo" in nova.corpo.camiseta], [201, "pedida", false]);
  assert.equal(await M.Auditoria.count({ where: { acao: "camiseta.recusada" } }), 1); assert.equal(await M.Camiseta.count(), 1);
  const outra = `/v1/equipe/camisetas/${(await M.Camiseta.findOne()).id}`; await equipe.n.patch(outra, { estado: "recusada", motivo }); assert.equal((await p.n.delete(url)).status, 204); assert.equal((await p.n.get(url)).corpo.camiseta, null);
});
test("nota do aplicativo: motivo até três estrelas, e avaliar de novo troca", async () => {
  const [p, loja] = [await novoAutonomo(), await novaEmpresa()];
  for (const x of [{ nota: 0 }, { nota: 6 }, { nota: 3 }, { nota: 2, notaTexto: "ruim" }, { nota: 5, notaTexto: "x".repeat(301) }]) assert.equal((await p.n.put("/v1/app/nota", x)).status, 400);
  assert.equal((await p.n.put("/v1/app/nota", { nota: 2, notaTexto: "Trava muito" })).status, 200); assert.deepEqual((await p.n.put("/v1/app/nota", { nota: 5 })).corpo, { nota: 5, notaTexto: "" });
  assert.equal((await loja.n.put("/v1/app/nota", { nota: 4 })).status, 200); assert.equal(await M.NotaApp.count(), 2);
});
test("termos: falta aceitar, aceitar, repetir, e na empresa só o Responsável", async () => {
  const [p, loja] = [await novoAutonomo(), await novaEmpresa()]; const gerente = await novoGestor(loja.empresa, "gerente");
  await M.Aceite.create({ contaId: p.conta.id, versao: "0.0", documentos: [], ip: "" });
  const t = (await p.n.get("/v1/termos")).corpo; assert.equal(t.falta, true); assert.equal(t.aceite, "0.0"); assert.equal(t.textos.length, 3);
  assert.equal((await p.n.post("/v1/termos/aceite", { versao: "0.0" })).status, 400);
  const r = (await p.n.post("/v1/termos/aceite", { versao: VERSAO_LEGAL })).corpo; assert.equal(r.falta, false); assert.equal(r.aceite, VERSAO_LEGAL); assert.equal(r.aceites.length, 2);
  await p.n.post("/v1/termos/aceite", { versao: VERSAO_LEGAL }); assert.equal(await M.Aceite.count({ where: { contaId: p.conta.id } }), 2);
  assert.equal((await gerente.n.post("/v1/termos/aceite", { versao: VERSAO_LEGAL })).status, 403); await loja.n.post("/v1/termos/aceite", { versao: VERSAO_LEGAL });
  const g = (await gerente.n.get("/v1/termos")).corpo; assert.equal(g.falta, false); assert.equal(g.aceites[0].quem, loja.gestor.nome); assert.equal(g.textos.length, 2);
});
test("documentos: pedido da equipe, envio, recusa, aprovação e quem abre", async () => {
  const [p, outro, equipe] = [await novoAutonomo(), await novoAutonomo(), await novaEquipe()];
  await arquivo(p.n, p.conta, "frente"); const hoje = diaEm(new Date());
  let d = (await p.n.get("/v1/documentos")).corpo; assert.deepEqual(d.documentos, { identidade: "ok", selfie: "falta", endereco: "falta", alimentos: "falta" }); assert.equal(d.docPedido, null); assert.equal(d.pagamentos.extrato.pix, 0);
  assert.equal((await p.n.post("/v1/documentos/identidade")).corpo.error, "ja-aprovado"); assert.equal((await p.n.post("/v1/documentos/passaporte")).status, 404);
  const pedir = (corpo) => equipe.n.post(`/v1/equipe/contas/${p.conta.id}/documentos`, corpo);
  assert.equal((await pedir({ documento: "endereco", motivo: "curto" })).status, 400); assert.equal((await pedir({ documento: "endereco", motivo: "Falta o comprovante.", ate: "2020-01-01" })).status, 400);
  const ate = somarDias(hoje, 5); const ped = await pedir({ documento: "endereco", motivo: "Falta o comprovante.", ate }); assert.equal(ped.status, 200);
  assert.deepEqual((await p.n.get("/v1/documentos")).corpo.docPedido, { doc: "endereco", motivo: "Falta o comprovante.", ate, situacao: "" });
  const envio = (await p.n.post("/v1/documentos/endereco")).corpo; assert.equal((await p.n.post("/v1/documentos/endereco/confirmar", { arquivo: envio.id })).corpo.error, "sem-arquivo");
  assert.equal((await outro.n.put(envio.enviarPara, FOTO)).status, 404); assert.equal((await p.n.put(envio.enviarPara, FOTO)).status, 200);
  assert.equal((await outro.n.post("/v1/documentos/endereco/confirmar", { arquivo: envio.id })).status, 422);
  const dois = await Promise.all([1, 2].map(() => p.n.post("/v1/documentos/endereco/confirmar", { arquivo: envio.id }))); assert.deepEqual(dois.map((r) => r.status).sort(), [200, 409]);
  d = (await p.n.get("/v1/documentos")).corpo; assert.equal(d.docPedido.situacao, "analise"); assert.equal(d.docPedido.arquivo, "Foto"); assert.equal(d.docPedido.enviado, hoje);
  assert.equal((await p.n.get("/v1/documentos/endereco/arquivo")).status, 200); assert.equal((await outro.n.get("/v1/documentos/endereco/arquivo")).status, 404);
  const fila = (await equipe.n.get("/v1/equipe/documentos")).corpo.itens[0]; assert.equal(fila.name, "Comprovante de endereço"); assert.equal((await equipe.n.get(fila.arquivo.endereco)).status, 200); assert.equal(await M.Auditoria.count({ where: { acao: "arquivo.abrir" } }), 1);
  assert.equal((await equipe.n.post(`/v1/equipe/documentos/${fila.id}/decisao`, { decisao: "recusar" })).status, 400);
  await equipe.n.post(`/v1/equipe/documentos/${fila.id}/decisao`, { decisao: "recusar", motivo: "A imagem enviada não estava legível." });
  d = (await p.n.get("/v1/documentos")).corpo; assert.equal(d.docPedido.situacao, ""); assert.equal(d.docPedido.motivo, "A imagem enviada não estava legível."); assert.equal(d.documentos.endereco, "falta");
  assert.equal((await equipe.n.post(`/v1/equipe/documentos/${fila.id}/decisao`, { decisao: "aprovar" })).corpo.error, "ja-decidido");
  const de_novo = (await p.n.post("/v1/documentos/endereco")).corpo; await p.n.put(de_novo.enviarPara, FOTO); await p.n.post("/v1/documentos/endereco/confirmar", { arquivo: de_novo.id });
  assert.equal((await equipe.n.post(`/v1/equipe/documentos/${fila.id}/decisao`, { decisao: "aprovar" })).corpo.state, "ok");
  d = (await p.n.get("/v1/documentos")).corpo; assert.equal(d.docPedido, null); assert.equal(d.documentos.endereco, "ok");
  // Fora da lista: o nome escrito vale como título.
  await pedir({ documento: "Carteira de saúde", motivo: "A loja pede este papel." }); assert.equal((await p.n.get("/v1/documentos")).corpo.docPedido.doc, "Carteira de saúde"); assert.equal((await p.n.post(`/v1/documentos/${encodeURIComponent("Carteira de saúde")}`)).status, 201);
});
test("documentos da empresa: Responsável envia, Financeiro só vê a cobrança, Gerente não entra", async () => {
  const [loja, equipe] = [await novaEmpresa(), await novaEquipe()]; const [gerente, financeiro] = [await novoGestor(loja.empresa, "gerente"), await novoGestor(loja.empresa, "financeiro")];
  assert.deepEqual((await loja.n.get("/v1/documentos")).corpo.documentos, { "contrato-social": "falta", responsavel: "falta", procuracao: "falta" });
  const f = (await financeiro.n.get("/v1/documentos")).corpo; assert.equal(f.enviados, undefined); assert.ok(f.cobranca); assert.equal((await gerente.n.get("/v1/documentos")).status, 403); assert.equal((await financeiro.n.post("/v1/documentos/procuracao")).status, 403);
  assert.equal((await equipe.n.post(`/v1/equipe/contas/${gerente.conta.id}/documentos`, { documento: "procuracao", motivo: "Falta a procuração." })).corpo.error, "nao-responsavel");
  const e = (await loja.n.post("/v1/documentos/contrato-social")).corpo; assert.equal((await loja.n.put(e.enviarPara, PDF)).status, 200); assert.equal((await loja.n.post("/v1/documentos/contrato-social/confirmar", { arquivo: e.id })).status, 200);
});
test("LGPD: pedir, prazo de 15 dias, resposta da equipe e retirar", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()]; assert.equal((await p.n.post("/v1/lgpd/pedidos", { tipo: "seguro" })).status, 400); assert.equal((await p.n.post("/v1/lgpd/pedidos", { tipo: "apagar", texto: "x".repeat(501) })).status, 400);
  const r = (await p.n.post("/v1/lgpd/pedidos", { tipo: "partilha" })).corpo; assert.equal(r.assunto, "Saber com quem compartilham"); assert.equal(r.prazo, somarDias(r.data, 15));
  await equipe.n.post(`/v1/equipe/pedidos/${r.id}/mensagens`, { texto: "Só as lojas das missões." }); assert.equal((await p.n.get("/v1/lgpd/pedidos")).corpo.itens[0].conversa[0].texto, "Só as lojas das missões.");
  assert.equal((await p.n.get("/v1/suporte/pedidos")).corpo.total, 0); assert.equal((await p.n.delete(`/v1/seguro/pedidos/${r.id}`)).status, 404); assert.equal((await p.n.delete(`/v1/lgpd/pedidos/${r.id}`)).status, 204); assert.equal((await p.n.get("/v1/lgpd/pedidos")).corpo.total, 0);
});
test("cópia do autônomo: tudo dele, nada de outra pessoa nem da loja", async () => {
  const [p, colega, loja] = [await novoAutonomo({ nome: "Marina Alves", bio: "Gosto de caixa." }), await novoAutonomo({ nome: "Zeferino Colega" }), await novaEmpresa()];
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, codigo: "874512", notas: "Procure o Gumercindo", publicadaPorNome: "Quitéria", pessoas: [[p.conta, "finalizada", { horasOkEm: new Date(), valorCentavos: 8000 }], [colega.conta, "finalizada"]] });
  await M.Relacao.create({ empresaId: loja.empresa.id, contaId: p.conta.id, tipo: "bloqueado" }); await M.Gasto.create({ contaId: p.conta.id, tipo: "Transporte", centavos: 990, dia: "2026-12-01", nota: "" });
  assert.equal((await navegador().get("/v1/lgpd/copia")).status, 401);
  const r = await p.n.get("/v1/lgpd/copia"); assert.equal(r.status, 200); assert.match(r.cabecalhos.get("content-disposition"), /ponto-uniao-meus-dados\.json/); const texto = JSON.stringify(r.corpo);
  for (const x of ["Zeferino", "874512", "Gumercindo", "Quitéria", '"bloqueado"', '"people"', colega.conta.id, loja.empresa.cnpj, "senhaHash"]) assert.ok(!texto.includes(x), x);
  for (const k of ["code", "company", "by", "at", "batch", "barred", "lost", "prepaid", "settled", "notes"]) assert.ok(!(k in r.corpo.dados.missoes[0]), k);
  assert.equal(r.corpo.dados.perfil.nome, "Marina Alves"); assert.equal(r.corpo.dados.perfil.cpf, CPF); assert.equal(r.corpo.dados.missoes[0].minhaParte.value, 80); assert.equal(r.corpo.configuracoes.gastos[0].valor, 9.9);
  assert.equal(await M.Auditoria.count({ where: { acao: "lgpd.copia" } }), 1);
  for (let i = 0; i < 4; i++) await p.n.get("/v1/lgpd/copia"); assert.equal((await p.n.get("/v1/lgpd/copia")).status, 429);
});
test("cópia do autônomo não conta a taxa que a empresa paga", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const p = await novoAutonomo();
  const m = await novaMissao({ empresa, unidade, emHoras: 5, pessoas: [[p.conta, "reservada"]] }); await m.update({ taxaPct: 10 });
  const tudo = JSON.stringify((await p.n.get("/v1/lgpd/copia")).corpo.dados.missoes); assert.ok(tudo.includes(m.id)); assert.doesNotMatch(tudo, /taxa|fee/i);
});
test("cópia da empresa: Responsável leva a empresa sem o código; os outros, só a parte deles", async () => {
  const [p, loja] = [await novoAutonomo({ nome: "Marina Alves" }), await novaEmpresa({ unidades: ["Centro", "Sul"] })]; const [centro, sul] = loja.unidades;
  await novaMissao({ empresa: loja.empresa, unidade: centro, codigo: "874512", pessoas: [[p.conta, "reservada"]] });
  const [gerente, financeiro] = [await novoGestor(loja.empresa, "gerente", centro.id), await novoGestor(loja.empresa, "financeiro", sul.id)];
  const dono = (await loja.n.get("/v1/lgpd/copia")).corpo; assert.equal(dono.missoes.length, 1); assert.ok(!JSON.stringify(dono).includes("874512")); assert.ok(dono.faturas && dono.saldo);
  const g = (await gerente.n.get("/v1/lgpd/copia")).corpo; assert.deepEqual(Object.keys(g).sort(), ["geradoEm", "gestor", "preferencias", "unidades"]); assert.deepEqual(g.unidades.map((u) => u.nome), ["Centro"]); assert.ok(!JSON.stringify(g).includes("Marina"));
  const f = (await financeiro.n.get("/v1/lgpd/copia")).corpo; assert.deepEqual(Object.keys(f.saldo), [sul.id]); assert.equal(f.missoes, undefined);
});
test("cópia: muitas missões, mesmas consultas", async () => {
  const [p, loja] = [await novoAutonomo(), await novaEmpresa()]; const nova = (i) => novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30 - i * 5, pessoas: [[p.conta, "finalizada"]] });
  await nova(0); const uma = await consultas(() => p.n.get("/v1/lgpd/copia")); for (let i = 1; i < 200; i++) await nova(i);
  let r; const muitas = await consultas(async () => { r = await p.n.get("/v1/lgpd/copia"); }); assert.equal(r.corpo.dados.missoes.length, 200); assert.equal(uma, muitas);
});
test("conta desativada: vê o motivo, pede uma revisão, leva os dados; a equipe reativa", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()]; const url = `/v1/equipe/contas/autonomo/${p.conta.id}/situacao`;
  assert.equal((await p.n.post("/v1/conta/revisao", { texto: "Quero entender." })).corpo.error, "conta-ativa"); assert.equal((await equipe.n.post(url, { situacao: "desativada" })).status, 400);
  assert.equal((await equipe.n.post(url, { situacao: "desativada", motivo: "Dois cadastros com o mesmo rosto." })).status, 200); assert.equal((await equipe.n.post(url, { situacao: "desativada", motivo: "Dois cadastros com o mesmo rosto." })).status, 422);
  assert.equal((await p.n.get("/v1/autonomo/camiseta")).corpo.error, "conta-desativada");
  assert.deepEqual((await p.n.get("/v1/conta/revisao")).corpo, { conta: "desativada", contaMotivo: "Dois cadastros com o mesmo rosto.", revisao: null });
  const dois = await Promise.all([1, 2].map(() => p.n.post("/v1/conta/revisao", { texto: "É engano, sou uma pessoa só." }))); assert.deepEqual(dois.map((r) => r.status).sort(), [201, 409]);
  for (const c of ["/v1/lgpd/copia", "/v1/documentos", "/v1/suporte/pedidos"]) assert.equal((await p.n.get(c)).status, 200);
  const { id, tipo } = (await p.n.get("/v1/conta/revisao")).corpo.revisao; assert.equal(tipo, "revisao");
  assert.equal((await equipe.n.post(`/v1/equipe/revisoes/${id}/decisao`, { aceita: false, resposta: "Mande um documento." })).status, 200); assert.equal((await p.n.get("/v1/conta/revisao")).corpo.revisao.situacao, "respondido");
  assert.equal((await equipe.n.post(`/v1/equipe/revisoes/${id}/decisao`, { aceita: true, resposta: "Tudo certo." })).status, 200); assert.equal((await p.n.get("/v1/autonomo/camiseta")).status, 200); assert.equal((await equipe.n.post(`/v1/equipe/revisoes/${id}/decisao`, { aceita: true, resposta: "Tudo certo." })).status, 422);
  assert.equal(await M.Auditoria.count({ where: { acao: ["conta.desativar", "conta.reativar"] } }), 2); assert.ok(enviados.some((e) => e.para === p.conta.email));
});
test("empresa desativada: só o Responsável pede; reativar volta; lista da equipe acha pelo nome", async () => {
  const [loja, equipe] = [await novaEmpresa(), await novaEquipe()]; const gerente = await novoGestor(loja.empresa, "gerente");
  await equipe.n.post(`/v1/equipe/contas/empresa/${loja.empresa.id}/situacao`, { situacao: "desativada", motivo: "CNPJ baixado na Receita." });
  assert.equal((await gerente.n.get("/v1/conta/revisao")).corpo.conta, "desativada"); assert.equal((await gerente.n.post("/v1/conta/revisao", { texto: "Podem rever, por favor?" })).status, 403);
  const { id } = (await loja.n.post("/v1/conta/revisao", { texto: "O CNPJ já voltou." })).corpo; const l = (await equipe.n.get(`/v1/equipe/contas?area=empresa&situacao=desativada&busca=${encodeURIComponent(loja.empresa.nome.toLowerCase())}`)).corpo; assert.equal(l.total, 1);
  assert.equal((await equipe.n.get("/v1/equipe/contas?area=empresa&busca=%25")).corpo.total, 0, "% é letra, não curinga"); await equipe.n.post(`/v1/equipe/revisoes/${id}/decisao`, { aceita: true, resposta: "Voltou." }); await loja.empresa.reload(); assert.equal(loja.empresa.situacao, "ativa");
  assert.equal((await loja.n.get("/v1/equipe/contas?area=empresa")).status, 401);
});
test("nota contestada: a equipe vê a fila e decide", async () => {
  const [p, loja, equipe] = [await novoAutonomo(), await novaEmpresa(), await novaEquipe()]; const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, pessoas: [[p.conta, "finalizada", { horasOkEm: new Date(), notaPessoa: 1, notaPessoaTexto: "Não veio" }]] });
  const part = await M.Participacao.findOne({ where: { missaoId: m.id } }); await M.Contestacao.create({ tipo: "nota", contaId: p.conta.id, participacaoId: part.id, motivo: "A nota foi por engano", texto: "", situacao: "analise" });
  const [item] = (await equipe.n.get("/v1/equipe/avaliacoes")).corpo.itens; assert.equal(item.quem, "pessoa"); assert.deepEqual(item.nota, { stars: 1, text: "Não veio" });
  assert.equal((await equipe.n.post(`/v1/equipe/avaliacoes/${item.id}/decisao`, { aceita: true, resposta: "Retiramos a nota." })).status, 200); await part.reload(); assert.equal(part.notaPessoa, null); assert.equal((await equipe.n.get("/v1/equipe/avaliacoes")).corpo.total, 0);
});
test("excluir: recusa com o motivo enquanto houver missão, horas ou valor a receber", async () => {
  const [p, loja] = [await comSenha(await novoAutonomo()), await novaEmpresa()]; const url = "/v1/conta/excluir";
  assert.equal((await p.n.post(url, { ...EXCLUIR, confirmacao: "apagar" })).corpo.campo, "confirmacao"); assert.equal((await p.n.post(url, { ...EXCLUIR, senha: "errada-123" })).corpo.error, "senha-incorreta");
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], pessoas: [[p.conta, "reservada"]] }); const part = await M.Participacao.findOne({ where: { missaoId: m.id } });
  const falta = async () => { const r = await p.n.post(url, EXCLUIR); assert.equal(r.status, 422); return r.corpo.pendencias.map((x) => x.id); };
  assert.deepEqual(await falta(), ["missao"]); await part.update({ situacao: "finalizada" }); assert.deepEqual(await falta(), ["horas"]);
  await part.update({ horasOkEm: new Date(), valorCentavos: 8000 }); const g = await M.Ganho.create({ contaId: p.conta.id, participacaoId: part.id, missaoId: m.id, centavos: 8000 }); assert.deepEqual(await falta(), ["receber"]);
  const r = await M.Repasse.create({ contaId: p.conta.id, dia: "2026-12-18", tipo: "semanal", centavos: 8000, situacao: "enviando", idExterno: "x1", chaveMascarada: "ma•••@x.com" }); await g.update({ repasseId: r.id }); assert.deepEqual(await falta(), ["receber"]);
  await r.update({ situacao: "pago" }); await p.conta.reload(); assert.equal(p.conta.excluidaEm, null); assert.equal((await p.n.post(url, EXCLUIR)).status, 204);
  assert.equal(await M.Ganho.count(), 1, "o registro financeiro fica"); await r.reload(); assert.equal(r.chaveMascarada, "");
});
test("excluir autônomo: dados, documentos e sessões somem; e-mail e CPF ficam livres", async () => {
  const [p, loja, colega] = [await comSenha(await novoAutonomo({ nome: "Marina Alves", endereco: "Rua das Flores, 10", bio: "Oi", contatoNome: "Tia Zulmira" })), await novaEmpresa(), await novoAutonomo()]; const { email, cpfIndice } = p.conta;
  const outroAparelho = await entrarComo(p.conta); const id = await arquivo(p.n, p.conta, "frente");
  await p.n.post("/v1/suporte/pedidos", PEDIDO); await p.n.post("/v1/comunidade/dicas", { texto: "Chegue sempre cedo." }); await p.n.put("/v1/comunidade/dicas/d1/reacao", { reacao: "usar" }); await p.n.put("/v1/app/nota", { nota: 5 }); await p.n.post("/v1/autonomo/camiseta", { tamanho: "M", modo: "retirada" });
  await M.Aceite.create({ contaId: p.conta.id, versao: VERSAO_LEGAL, documentos: [], ip: "10.0.0.9" }); await M.Documento.create({ contaId: p.conta.id, tipo: "endereco", arquivoId: id, situacao: "ok" });
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -50, pessoas: [[p.conta, "falta", { negada: { reason: "outro", text: "Falei com o Beto", on: "2026-12-01", stage: "certa" }, notaLojaTexto: "Loja ruim" }]] });
  const dois = await Promise.all([p.n.post("/v1/conta/excluir", EXCLUIR), outroAparelho.post("/v1/conta/excluir", EXCLUIR)]); assert.deepEqual(dois.map((r) => r.status).sort(), [204, 401]);
  for (const n of [p.n, outroAparelho]) assert.equal((await n.get("/v1/suporte/pedidos")).status, 401); await assert.rejects(ler(id), "o arquivo saiu do disco");
  for (const x of ["Sessao", "Arquivo", "Documento", "Pedido", "Dica", "Reacao", "NotaApp", "Camiseta", "Evento"]) assert.equal(await M[x].count({ where: { contaId: p.conta.id } }), 0, x);
  const [conta, autonomo, part] = [await M.Conta.findByPk(p.conta.id), await M.Autonomo.findByPk(p.conta.id), await M.Participacao.findOne({ where: { missaoId: m.id } })]; const resto = JSON.stringify([conta, autonomo, part, await M.Aceite.findAll()]);
  for (const x of ["Marina", "Flores", "Zulmira", email, cpfIndice, "Beto", "Loja ruim", "10.0.0.9"]) assert.ok(!resto.includes(x), x); assert.equal(conta.cpfCifrado, null); assert.equal(autonomo.pixCifrado, null);
  await M.Conta.create({ tipo: "autonomo", email, senhaHash: "x", cpfIndice, emailConfirmadoEm: new Date() }); assert.ok(enviados.some((e) => e.para === email && /excluída/.test(e.assunto)));
  assert.equal((await loja.n.get("/v1/empresa")).status, 200); assert.equal((await colega.n.get("/v1/suporte/pedidos")).status, 200);
});
test("excluir gestor: o último Responsável não sai; com outro, sai sozinho e a empresa continua", async () => {
  const loja = await comSenha(await novaEmpresa()); const [u] = loja.unidades; const url = "/v1/conta/excluir";
  await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2026-11", vencimento: "2026-12-28", fechadaEm: new Date(), totalCentavos: 5000, situacao: "aberta" }); await M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos: 20000, texto: "Recarga", chave: "r1", em: new Date() }); await novaMissao({ empresa: loja.empresa, unidade: u, publicadaPor: loja.gestor.id, publicadaPorNome: loja.gestor.nome });
  const r = await loja.n.post(url, EXCLUIR); assert.equal(r.status, 422); assert.deepEqual(r.corpo.pendencias.map((x) => x.id), ["unico-responsavel", "missao", "fatura", "saldo"]);
  const outro = await comSenha(await novoGestor(loja.empresa, "dono")); await loja.n.post("/v1/suporte/pedidos", { ...PEDIDO, assunto: "Pagamento" });
  // Os dois Responsáveis saindo juntos: só um consegue.
  const dois = await Promise.all([loja.n.post(url, EXCLUIR), outro.n.post(url, EXCLUIR)]); assert.deepEqual(dois.map((x) => x.status).sort(), [204, 422]);
  const [saiu, fica] = dois[0].status === 204 ? [loja, outro] : [outro, loja]; await saiu.gestor.reload(); assert.equal(saiu.gestor.nome, "Conta excluída"); assert.ok(saiu.gestor.removidoEm);
  assert.equal((await fica.n.get("/v1/suporte/pedidos")).corpo.total, 1, "a conversa é da empresa"); await loja.empresa.reload(); assert.equal(loja.empresa.situacao, "ativa");
  const equipe = await comSenha(await novaEquipe()); assert.equal((await equipe.n.post(url, EXCLUIR)).status, 403);
});
test("excluir gestor que enviou a logo: a logo e o contrato da empresa continuam abrindo", async () => {
  const loja = await comSenha(await novaEmpresa()); const outro = await novoGestor(loja.empresa, "dono"); const pessoa = await novoAutonomo();
  assert.equal((await loja.n.put("/v1/empresa/foto", FOTO)).status, 200); await arquivo(loja.n, loja.conta, "contrato"); const rg = await arquivo(loja.n, loja.conta, "frente");
  const { foto } = (await outro.n.get("/v1/empresa")).corpo; assert.ok(foto); assert.equal((await loja.n.post("/v1/conta/excluir", EXCLUIR)).status, 204);
  assert.equal((await outro.n.get("/v1/empresa")).corpo.foto, foto); for (const t of ["512", "128", "64"]) assert.equal((await outro.n.get(foto.replace("/512", `/${t}`))).status, 200);
  assert.equal((await pessoa.n.get(foto.replace("/empresa/", "/autonomo/").replace("/512", "/128"))).status, 200); assert.equal((await outro.n.get("/v1/documentos/contrato-social/arquivo")).status, 200); await assert.rejects(ler(rg));
});
test("apoioBase: os campos do front, na empresa e no autônomo", async () => {
  const [p, loja] = [await novoAutonomo(), await novaEmpresa()]; await p.n.post("/v1/suporte/pedidos", PEDIDO); await p.n.post("/v1/lgpd/pedidos", { tipo: "acesso" });
  const b = await apoioBase(p.conta); assert.deepEqual(Object.keys(b).sort(), ["aceite", "aceites", "camiseta", "camisetaPix", "carteira", "chamados", "conta", "contaMotivo", "docPedido", "documentos", "mural", "nota", "notaTexto", "pedidos", "recusados", "termos", "trocados", "vida"].sort());
  assert.equal(b.chamados.length, 1); assert.equal(b.pedidos[0].tipo, "acesso"); assert.equal(b.camiseta, null); assert.deepEqual(b.mural, { reacoes: {}, dicas: [] }); assert.deepEqual(b.vida, { tipo: "frase", salvas: [] });
  await loja.empresa.update({ situacao: "bloqueada", motivo: "Fatura vencida" }); const e = await apoioBase(loja.conta); assert.equal(e.conta, "bloqueada"); assert.equal(e.contaMotivo, "Fatura vencida"); assert.equal(e.camiseta, undefined);
});
