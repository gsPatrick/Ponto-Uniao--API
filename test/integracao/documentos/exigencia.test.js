/** Exigido, opcional ou desligado: vale para quem começa depois. Pedir a todos é uma escolha à parte, com prazo, e ninguém perde o acesso. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { pedirAosPoucos } from "../../../src/features/documentos/para-todos.service.js";
import { contaNova, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const uso = (area, id, valor) => (v) => ({ ...v, [area]: v[area].map((d) => (d.id === id ? { ...d, uso: valor } : d)) });
const NR = { id: "nr-35", nome: "Trabalho em altura", ajuda: "O certificado.", texto: "Envie o certificado.", tipo: "Certificado", soFoto: true, uso: "exigido" };
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"), foto = () => sharp({ create: { width: 80, height: 60, channels: 3, background: "#f73" } }).jpeg().toBuffer();
const enviar = async (n, papel, corpo) => { const r = await n.post("/v1/cadastro/arquivos", { papel }); return r.status === 201 || r.status === 200 ? n.put(r.corpo.enviarPara, corpo ?? await foto()) : r; };
const ENDERECO = { cep: "01001-000", rua: "Praça da Sé", numero: "1", complemento: "", bairro: "Sé", cidade: "São Paulo", uf: "SP", cepVisto: "01001-000", cepLido: true };
const PESSOA = { nome: "Ana Souza Lima", nascimento: "10/05/1995", celular: "(11) 90000-0000", mae: "Rita Souza", semMae: false, contatoNome: "", contatoTelefone: "", ...ENDERECO, documento: "rg", funcoes: ["caixa"], distancia: "5", dias: ["1"], transporte: "onibus" };
const nomes = async (n) => ok(await n.get("/v1/cadastro")).documentos.map((d) => [d.id, d.exigido]);

test("exigido novo: quem começa depois precisa enviar, e quem já tinha começado não", async () => {
  const { n } = await novaEquipe(), antes = (await contaNova()).n;
  ok(await trocarConteudo(n, "documentos", (v) => ({ ...v, autonomo: [...v.autonomo, NR] })));
  const depois = (await contaNova({ email: "bia@exemplo.com", cpf: "111.444.777-35" })).n;
  assert.ok(!(await nomes(antes)).some(([id]) => id === "nr-35")); assert.ok((await nomes(depois)).some(([id, e]) => id === "nr-35" && e));
  assert.equal((await enviar(antes, "doc:nr-35")).status, 400, "não faz parte do cadastro de quem começou antes");
  ok(await depois.patch("/v1/cadastro", PESSOA)); for (const p of ["frente", "verso", "selfie"]) ok(await enviar(depois, p));
  const falta = await depois.post("/v1/cadastro/enviar"); assert.deepEqual([falta.status, falta.corpo.campo], [422, "doc:nr-35"]);
  assert.equal((await enviar(depois, "doc:nr-35", PDF)).status, 400, "este só aceita foto"); ok(await enviar(depois, "doc:nr-35")); ok(await depois.post("/v1/cadastro/enviar"));
  const c = await M.Cadastro.findOne({ where: { status: "analise" } }), visto = ok(await n.get(`/v1/equipe/cadastros/${c.contaId}`)); assert.ok(visto.documentos.some((d) => d.id === "nr-35" && d.enviado));
  ok(await n.post(`/v1/equipe/cadastros/${c.contaId}/decisao`, { decisao: "aprovar" })); ok(await depois.post("/v1/cadastro/entrar"));
  assert.deepEqual((await M.Documento.findAll({ where: { contaId: c.contaId } })).map((d) => [d.tipo, d.situacao]), [["nr-35", "ok"]]);
});
test("contrato social opcional: a prévia diz o que deixa de ser conferido, e a empresa nova envia sem ele", async () => {
  const { n } = await novaEquipe(), atual = ok(await n.get("/v1/equipe/conteudos/documentos"));
  const previa = ok(await n.post("/v1/equipe/conteudos/documentos/previa", { valor: uso("empresa", "contrato-social", "opcional")(atual.valor), base: atual.versao }));
  assert.ok(previa.avisos.some((a) => /deixa de conferir/.test(a)) && previa.avisos.some((a) => /quem começar o cadastro depois/.test(a)), JSON.stringify(previa.avisos));
  ok(await trocarConteudo(n, "documentos", uso("empresa", "contrato-social", "opcional")));
  const e = (await contaNova({ tipo: "empresa", email: "sonia@exemplo.com" })).n; assert.deepEqual((await nomes(e)).find(([id]) => id === "contrato-social"), ["contrato-social", false]);
  assert.ok(!ok(await e.get("/v1/cadastro")).itens.some((i) => i.nome === "Contrato social"));
});
test("documento com foto, selfie e procuração desligada: o painel recusa", async () => {
  const { n } = await novaEquipe();
  for (const [area, id, valor] of [["autonomo", "identidade", "opcional"], ["autonomo", "selfie", "desligado"], ["empresa", "responsavel", "opcional"], ["empresa", "procuracao", "desligado"]]) assert.equal((await trocarConteudo(n, "documentos", uso(area, id, valor))).status, 400, id);
});
test("pedir a todos: conta antes, pede uma vez a cada um, pula quem já tem, e ninguém perde o acesso", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), b = await novoAutonomo(), e = await novaEmpresa(), quem = { area: "autonomo", documento: "endereco" };
  await M.Documento.create({ contaId: b.conta.id, tipo: "endereco", situacao: "ok", pedido: false, motivo: "" });
  assert.equal(ok(await n.post("/v1/equipe/documentos/para-todos/previa", quem)).recebem, 1); assert.equal(await M.Documento.count(), 1);
  const corpo = { ...quem, motivo: "Precisamos confirmar os endereços.", ate: "2099-01-10" };
  assert.equal((await n.post("/v1/equipe/documentos/para-todos", { ...corpo, ate: undefined })).status, 400, "o prazo é obrigatório");
  ok(await n.post("/v1/equipe/documentos/para-todos", corpo), 201); assert.equal((await n.post("/v1/equipe/documentos/para-todos", corpo)).status, 409);
  const c = await novoAutonomo(); assert.equal(await pedirAosPoucos(), 1, "quem entrou depois do pedido segue a exigência do cadastro"); assert.equal(await pedirAosPoucos(), 0);
  const ds = await M.Documento.findAll({ where: { pedido: true } }); assert.deepEqual(ds.map((d) => [d.contaId, d.tipo, d.ate]), [[a.conta.id, "endereco", "2099-01-10"]]);
  ok(await a.n.get("/v1/documentos")); assert.equal((await a.conta.reload()).situacao, "ativa"); ok(await c.n.get("/v1/documentos"));
  const [linha] = ok(await n.get("/v1/equipe/documentos/para-todos")).itens; assert.deepEqual([linha.pedidos, !!linha.terminadoEm, linha.nome], [1, true, "Comprovante de endereço"]);
  assert.equal(await M.Evento.count({ where: { contaId: a.conta.id, modelo: "documento-pedido-prazo" } }), 1); assert.equal(await M.Auditoria.count({ where: { acao: "documento.pedir-a-todos" } }), 1);
  assert.equal((await a.n.post("/v1/equipe/documentos/para-todos/previa", quem)).status, 401, "só a equipe");
  assert.equal(ok(await n.post("/v1/equipe/documentos/para-todos/previa", { area: "empresa", documento: "contrato-social" })).recebem, 1); assert.ok(e);
});
