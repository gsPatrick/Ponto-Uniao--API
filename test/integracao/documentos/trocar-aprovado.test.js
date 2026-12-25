/** Trocar um documento aprovado volta para "em análise", e o aprovado fica guardado até a equipe decidir. */
import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { env } from "../../../src/config/env.js";
import { contaEmVerificacao } from "../../../src/features/alertas/alertas.service.js";
import { documentoValendo } from "../../../src/features/documentos/documentos.service.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, subir, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const foto = (cor) => sharp({ create: { width: 40, height: 30, channels: 3, background: cor } }).jpeg().toBuffer();
const [VERDE, AZUL, ROSA] = await Promise.all(["#0a7", "#07a", "#a07"].map(foto));
const noDisco = (id) => access(join(env.ARQUIVOS_PASTA, id.slice(0, 2), id)).then(() => true, () => false);
async function subirArquivo(n, tipo, conteudo, corpo) {
  const e = await n.post(`/v1/documentos/${tipo}`, corpo); assert.equal(e.status, 201, JSON.stringify(e.corpo));
  assert.equal((await n.put(e.corpo.enviarPara, conteudo)).status, 200); return e.corpo.id;
}
async function enviar(n, tipo, conteudo, corpo) {
  const id = await subirArquivo(n, tipo, conteudo, corpo), r = await n.post(`/v1/documentos/${tipo}/confirmar`, { arquivo: id, ...corpo });
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); return { id, ...r.corpo };
}
const TROCAR = { trocar: true };
const fila = async (equipe) => (await equipe.n.get("/v1/equipe/documentos")).corpo.itens;
const decidir = async (equipe, corpo) => { const [d] = await fila(equipe); const r = await equipe.n.post(`/v1/equipe/documentos/${d.id}/decisao`, corpo); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return r.corpo; };
const RECUSA = { decisao: "recusar", motivo: "A imagem enviada não estava legível." };
const estado = async (n, tipo) => (await n.get("/v1/documentos")).corpo.documentos[tipo];
/** Uma pessoa com o comprovante aprovado. */
async function aprovada() {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()], { id } = await enviar(p.n, "endereco", VERDE);
  await decidir(equipe, { decisao: "aprovar" }); return { p, equipe, id, q: { conta: p.conta } };
}

test("aprovado, trocado e aprovado de novo: vale, para de valer e volta a valer", async () => {
  const { p, equipe, id, q } = await aprovada();
  assert.equal(await documentoValendo(q, "endereco"), true);
  const novo = await enviar(p.n, "endereco", AZUL, TROCAR);
  assert.equal(novo.state, "analise"); assert.equal(await documentoValendo(q, "endereco"), false);
  const [d] = await fila(equipe); assert.equal(d.arquivo.id, novo.id); assert.deepEqual(d.anteriores.map((a) => a.id), [id]);
  assert.equal((await equipe.n.get(d.anteriores[0].endereco)).status, 200, "a equipe abre o anterior para comparar");
  const r = await decidir(equipe, { decisao: "aprovar" }); assert.deepEqual([r.state, r.anteriores], ["ok", []]);
  assert.equal(await documentoValendo(q, "endereco"), true);
  assert.equal(await M.Arquivo.count({ where: { id } }), 0); assert.deepEqual([await noDisco(id), await noDisco(novo.id)], [false, true]);
  assert.equal(await M.Auditoria.count({ where: { acao: "documento.trocar", contaId: p.conta.id } }), 1);
});
test("trocar várias vezes antes da resposta compara sempre com o último aprovado", async () => {
  const { p, equipe, id } = await aprovada();
  const segundo = await enviar(p.n, "endereco", AZUL, TROCAR), terceiro = await enviar(p.n, "endereco", ROSA, TROCAR);
  const itens = await fila(equipe); assert.equal(itens.length, 1);
  assert.equal(itens[0].arquivo.id, terceiro.id); assert.deepEqual(itens[0].anteriores.map((a) => a.id), [id]); assert.equal(await noDisco(segundo.id), false, "o envio abandonado sai do disco");
});
test("recusada sem motivo da lista, o anterior não volta a valer, mas segue guardado para o próximo envio", async () => {
  const { p, equipe, id, q } = await aprovada();
  await enviar(p.n, "endereco", AZUL, TROCAR); await decidir(equipe, RECUSA);
  assert.equal(await estado(p.n, "endereco"), "falta"); assert.equal(await documentoValendo(q, "endereco"), false);
  await enviar(p.n, "endereco", ROSA); assert.deepEqual((await fila(equipe))[0].anteriores.map((a) => a.id), [id]);
  await decidir(equipe, { decisao: "aprovar" }); assert.equal(await documentoValendo(q, "endereco"), true); assert.equal(await noDisco(id), false);
});
test("a equipe pede de novo um documento aprovado: para de valer, e o aprovado fica para comparar", async () => {
  const { p, equipe, id, q } = await aprovada();
  assert.equal((await equipe.n.post(`/v1/equipe/contas/${p.conta.id}/documentos`, { documento: "endereco", motivo: "O endereço mudou." })).status, 200);
  assert.equal(await documentoValendo(q, "endereco"), false);
  await enviar(p.n, "endereco", AZUL); assert.deepEqual((await fila(equipe))[0].anteriores.map((a) => a.id), [id]);
});
test("documento do cadastro trocado: frente e verso aprovados ficam para comparar", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()], q = { conta: p.conta };
  const partes = await M.Arquivo.bulkCreate(["frente", "verso"].map((papel) => ({ contaId: p.conta.id, papel, mime: "image/jpeg", tamanho: 9, situacao: "pronto" })));
  assert.equal(await documentoValendo(q, "identidade"), true);
  await enviar(p.n, "identidade", AZUL, TROCAR); assert.equal(await documentoValendo(q, "identidade"), false);
  assert.deepEqual((await fila(equipe))[0].anteriores.map((a) => a.papel), ["frente", "verso"]);
  await decidir(equipe, { decisao: "aprovar" }); assert.equal(await M.Arquivo.count({ where: { id: partes.map((a) => a.id) } }), 2, "o cadastro continua com o que foi conferido");
});
test("a mesma confirmação repetida pelo celular não perde o aprovado", async () => {
  const { p, equipe, id } = await aprovada(), novo = await subirArquivo(p.n, "endereco", AZUL, TROCAR);
  const r = await Promise.all([1, 2, 3].map(() => p.n.post("/v1/documentos/endereco/confirmar", { arquivo: novo, ...TROCAR })));
  assert.deepEqual(r.map((x) => [x.status, x.corpo.state]), Array(3).fill([200, "analise"])); assert.deepEqual((await fila(equipe))[0].anteriores.map((a) => a.id), [id]);
});
test("a reserva já feita não cai quando a pessoa troca o documento", async () => {
  const { p } = await aprovada(), e = await novaEmpresa(), m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], pessoas: [[p.conta, "reservada"]] });
  await enviar(p.n, "endereco", AZUL, TROCAR); assert.equal((await M.Participacao.findOne({ where: { missaoId: m.id } })).situacao, "reservada");
});
test("documento da empresa: outro Responsável troca, e o aprovado continua guardado", async () => {
  const [e, equipe] = [await novaEmpresa(), await novaEquipe()], b = await novoGestor(e.empresa, "dono");
  const { id } = await enviar(e.n, "contrato-social", VERDE); await decidir(equipe, { decisao: "aprovar" });
  await enviar(b.n, "contrato-social", AZUL, TROCAR); assert.equal(await estado(e.n, "contrato-social"), "analise");
  assert.equal(await documentoValendo({ conta: b.conta, gestor: b.gestor }, "contrato-social"), false);
  const itens = await fila(equipe); assert.equal(itens.length, 1); assert.deepEqual(itens[0].anteriores.map((a) => a.id), [id]);
});
const base = async (n, area = "autonomo") => (await n.get(`/v1/${area}/base`)).corpo.settings;
const NOTA = "O nome da conta de luz foi coberto e reescrito.";
for (const recusa of ["ilegivel", "arquivo-errado", "incompleto"]) test(`troca recusada como ${recusa}: o aprovado volta a valer com as datas dele, e a pessoa lê por quê`, async () => {
  const { p, equipe, id, q } = await aprovada(); await M.Documento.update({ aprovadoEm: "2026-11-03T15:00:00Z" }, { where: { contaId: p.conta.id } });
  const novo = await enviar(p.n, "endereco", AZUL, TROCAR); assert.deepEqual(Object.keys((await base(p.n)).trocados), ["endereco"]);
  const r = await decidir(equipe, { decisao: "recusar", recusa }); assert.deepEqual([r.state, r.arquivo.id, r.anteriores, r.alertas], ["ok", id, [], []]);
  assert.equal(await documentoValendo(q, "endereco"), true); assert.deepEqual([await noDisco(id), await noDisco(novo.id)], [true, false]);
  const s = await base(p.n); assert.deepEqual([s.trocados, s.docPedido, s.documentos.endereco], [{}, null, "ok"]); assert.ok(s.recusados.endereco.length > 10);
  const [d] = (await p.n.get("/v1/documentos")).corpo.enviados.filter((x) => x.id === "endereco"); assert.deepEqual(d.details.find(([k]) => k === "Aprovado em"), ["Aprovado em", "03/11/2026"]);
  assert.match(JSON.stringify((await p.n.get("/v1/autonomo/base")).corpo.events), /voltou a valer/);
  await enviar(p.n, "endereco", ROSA, TROCAR); assert.deepEqual((await base(p.n)).recusados, {}, "o envio novo limpa o motivo antigo");
});
/** O comprovante aprovado foi trocado por um arquivo que a equipe achou suspeito. */
async function suspeito(recusa = "suspeita") {
  const x = await aprovada(), novo = await enviar(x.p.n, "endereco", AZUL, TROCAR); await decidir(x.equipe, { decisao: "recusar", recusa, nota: NOTA });
  const [alerta] = (await x.equipe.n.get("/v1/equipe/alertas")).corpo.itens;
  const responder = async (corpo) => { const r = await x.equipe.n.post(`/v1/equipe/alertas/${alerta.id}/decisao`, { nota: "Conferi com a pessoa pelo suporte.", ...corpo }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return r.corpo; };
  return { ...x, novo, alerta, responder };
}
for (const recusa of ["suspeita", "adulterado"]) test(`troca recusada como ${recusa}: não volta a valer, abre um alerta que trava a conta, e a pessoa lê um texto neutro`, async () => {
  const { p, equipe, q, novo, alerta } = await suspeito(recusa); assert.equal(await documentoValendo(q, "endereco"), false);
  assert.deepEqual([alerta.conta, alerta.origem, alerta.doc, alerta.recusa, alerta.nota, alerta.situacao, alerta.trava], [p.conta.id, "documento", "endereco", recusa, NOTA, "aberto", true]); assert.equal(await contaEmVerificacao(p.conta.id), true);
  const linhas = await M.Auditoria.findAll({ where: { acao: "alerta.fraude" } }); assert.equal(linhas.length, 1, "uma linha só"); assert.doesNotMatch(JSON.stringify(linhas), /coberto e reescrito/);
  for (const rota of ["/v1/autonomo/base", "/v1/documentos", "/v1/lgpd/copia"]) { const r = await p.n.get(rota); assert.equal(r.status, 200, rota); assert.doesNotMatch(JSON.stringify(r.corpo), /fraude|suspeita de|adulterad|coberto e reescrito/i, rota); }
  const { docPedido } = await base(p.n); assert.equal(docPedido.suporte, true); assert.match(docPedido.motivo, /Fale com o suporte/);
  // O arquivo suspeito fica guardado: não entra outro no lugar até a equipe responder o alerta.
  for (const corpo of [undefined, TROCAR]) assert.equal((await p.n.post("/v1/documentos/endereco", corpo)).corpo.error, "fale-com-suporte"); assert.equal(await noDisco(novo.id), true);
  assert.equal((await equipe.n.post(`/v1/equipe/contas/${p.conta.id}/documentos`, { documento: "endereco", motivo: "Mande outro, por favor." })).corpo.error, "com-alerta");
});
test("suspeita sem nota, ou com texto livre para a pessoa, é recusada", async () => {
  const { p, equipe } = await aprovada(); await enviar(p.n, "endereco", AZUL, TROCAR); const [d] = await fila(equipe);
  for (const falta of [{}, { nota: "curta" }, { nota: NOTA, motivo: "Você falsificou este papel." }]) assert.equal((await equipe.n.post(`/v1/equipe/documentos/${d.id}/decisao`, { decisao: "recusar", recusa: "suspeita", ...falta })).status, 400, JSON.stringify(falta));
  assert.equal(await M.Alerta.count(), 0); assert.equal(await estado(p.n, "endereco"), "analise");
});
test("alerta limpo sem aceitar: o aprovado de antes volta a valer, e a conta destrava", async () => {
  const { p, q, id, novo, responder } = await suspeito(); await responder({ decisao: "limpar" });
  assert.deepEqual([await documentoValendo(q, "endereco"), await contaEmVerificacao(p.conta.id)], [true, false]); assert.equal((await M.Documento.findOne({ where: { contaId: p.conta.id } })).arquivoId, id);
  assert.equal(await M.Arquivo.count({ where: { id: novo.id } }), 0); await enviar(p.n, "endereco", ROSA, TROCAR);
});
test("alerta limpo aceitando: o arquivo novo passa a valer, e o antigo sai", async () => {
  const { p, q, id, novo, responder } = await suspeito(); await responder({ decisao: "limpar", aceitar: true });
  assert.equal(await documentoValendo(q, "endereco"), true); assert.equal((await M.Documento.findOne({ where: { contaId: p.conta.id } })).arquivoId, novo.id); assert.equal(await M.Arquivo.count({ where: { id } }), 0);
  const s = await base(p.n); assert.deepEqual([s.docPedido, s.recusados], [null, {}]);
});
test("alerta confirmado: nada volta a valer nem destrava", async () => {
  const { p, q, novo, responder } = await suspeito(); await responder({ decisao: "confirmar" });
  assert.deepEqual([await documentoValendo(q, "endereco"), await contaEmVerificacao(p.conta.id), await noDisco(novo.id)], [false, true, true]); assert.equal((await p.n.post("/v1/documentos/endereco")).corpo.error, "fale-com-suporte");
});
test("alerta no primeiro envio: limpo sem aceitar, a pessoa pode enviar de novo", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()]; await enviar(p.n, "endereco", VERDE); await decidir(equipe, { decisao: "recusar", recusa: "suspeita", nota: NOTA });
  const [a] = (await equipe.n.get("/v1/equipe/alertas")).corpo.itens; assert.equal((await equipe.n.post(`/v1/equipe/alertas/${a.id}/decisao`, { decisao: "limpar", nota: "Era a foto cortada mesmo." })).status, 200);
  assert.equal(await documentoValendo({ conta: p.conta }, "endereco"), false); const { docPedido } = await base(p.n); assert.equal(docPedido.suporte, undefined); assert.match(docPedido.motivo, /Envie outro/); await enviar(p.n, "endereco", ROSA);
});
test("com a regra desligada, o alerta existe, mas a conta não trava", async () => {
  await trocarRegras({ FRAUDE_BLOQUEIA_CONTA: false }); const { p, alerta } = await suspeito(); assert.deepEqual([alerta.trava, await contaEmVerificacao(p.conta.id)], [false, false]);
});
/** Um documento de empresa aprovado, trocado e recusado. */
async function deEmpresa(tipo, corpo) {
  const [e, equipe] = [await novaEmpresa(), await novaEquipe()], q = { conta: e.conta, gestor: e.gestor }, { id } = await enviar(e.n, tipo, VERDE);
  await decidir(equipe, { decisao: "aprovar" }); await enviar(e.n, tipo, AZUL, TROCAR); await decidir(equipe, { decisao: "recusar", ...corpo });
  const limparAlerta = async () => { const [a] = (await equipe.n.get("/v1/equipe/alertas")).corpo.itens, r = await equipe.n.post(`/v1/equipe/alertas/${a.id}/decisao`, { decisao: "limpar", nota: "Conferi com a Junta Comercial." }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); };
  return { e, equipe, id, limparAlerta, vale: () => documentoValendo(q, tipo) };
}
for (const recusa of ["ilegivel", "arquivo-errado", "incompleto"]) test(`empresa, ${recusa}: o contrato social aprovado volta a valer; a procuração não, e pede envio novo`, async () => {
  assert.equal(await (await deEmpresa("contrato-social", { recusa })).vale(), true); await limpar();
  const { e, equipe, id, vale } = await deEmpresa("procuracao", { recusa }); assert.equal(await vale(), false); assert.equal(await estado(e.n, "procuracao"), "falta");
  const { docPedido } = await base(e.n, "empresa"); assert.deepEqual([docPedido.doc, docPedido.recusado], ["procuracao", true]); assert.ok(docPedido.motivo.length > 10);
  await enviar(e.n, "procuracao", ROSA); assert.deepEqual((await fila(equipe))[0].anteriores.map((a) => a.id), [id], "a antiga fica só para comparar");
  await decidir(equipe, { decisao: "aprovar" }); assert.equal(await vale(), true);
});
for (const [tipo, volta] of [["contrato-social", true], ["responsavel", true], ["procuracao", false]]) test(`empresa, suspeita em ${tipo}: nada volta com o alerta aberto; limpo sem aceitar, ${volta ? "volta" : "precisa de envio novo"}`, async () => {
  const { e, vale, limparAlerta } = await deEmpresa(tipo, { recusa: "adulterado", nota: NOTA }); assert.equal(await vale(), false);
  for (const corpo of [undefined, TROCAR]) assert.equal((await e.n.post(`/v1/documentos/${tipo}`, corpo)).corpo.error, "fale-com-suporte");
  await limparAlerta(); assert.equal(await vale(), volta); if (!volta) await enviar(e.n, tipo, ROSA);
});
test("a equipe pediu outro porque o aprovado venceu: erro de envio não devolve o vencido", async () => {
  const { p, equipe, q } = await aprovada(); await equipe.n.post(`/v1/equipe/contas/${p.conta.id}/documentos`, { documento: "endereco", motivo: "O comprovante venceu." });
  await enviar(p.n, "endereco", AZUL); await decidir(equipe, { decisao: "recusar", recusa: "ilegivel" }); assert.equal(await documentoValendo(q, "endereco"), false);
});
test("primeiro envio recusado por erro de envio não tem o que devolver", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()]; await enviar(p.n, "endereco", VERDE); await decidir(equipe, { decisao: "recusar", recusa: "incompleto" });
  assert.equal(await documentoValendo({ conta: p.conta }, "endereco"), false); assert.equal((await base(p.n)).docPedido.recusado, true);
});
test("documento do cadastro trocado e recusado por erro de envio: frente e verso voltam a valer", async () => {
  const [e, equipe] = [await novaEmpresa(), await novaEquipe()], q = { conta: e.conta, gestor: e.gestor };
  const partes = await M.Arquivo.bulkCreate(["frente", "verso"].map((papel) => ({ contaId: e.conta.id, papel, mime: "image/jpeg", tamanho: 9, situacao: "pronto" })));
  await enviar(e.n, "responsavel", AZUL, TROCAR); assert.equal(await documentoValendo(q, "responsavel"), false);
  await decidir(equipe, { decisao: "recusar", recusa: "arquivo-errado" }); assert.equal(await documentoValendo(q, "responsavel"), true);
  const [d] = (await e.n.get("/v1/documentos")).corpo.enviados.filter((x) => x.id === "responsavel"); assert.deepEqual(d.arquivos.map((x) => x.parte), partes.map((x) => x.papel));
});
