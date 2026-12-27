import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { empresaBase } from "../../../src/features/empresa-conta/empresa-base.service.js";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { fusoDoEstado } from "../../../src/utils/fuso.js";
import { agora, daqui } from "../../../src/utils/relogio.js";
import { contarConsultas, descer, fora, limpar, modelos, navegador, novaEmpresa, novaMissao, novoAutonomo, novoGestor, SENHA, subir } from "../../apoio/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

const { Auditoria, Cobranca, Empresa, Gestor, Participacao, Relacao, Sessao, Unidade, sequelize } = modelos;
before(subir); after(descer); beforeEach(limpar);

const comSenha = async (g) => { await g.conta.update({ senhaHash: await guardarSenha(SENHA) }); return g; };
const tirar = (n, id, senha = SENHA) => n.delete(`/v1/empresa/gestores/${id}`, { senha });
const RUA = "Rua Nova, 10, Centro";
const ANA = { nome: "Ana Dias", email: "ana@loja.com", papel: "gerente" };
const tokenDe = (link) => new URL(link, "http://x").searchParams.get("g");
const consultas = async (fn) => (await contarConsultas(fn))[1];

test("dados: salva com os limites do front e nunca aceita o que é só da equipe", async () => {
  const { n, empresa } = await novaEmpresa();
  const r = await n.patch("/v1/empresa", { nome: "Mercado Sol", segmento: "atacado", telefone: "1130000000", email: "Oi@Loja.com", sobre: "Um lugar bom de trabalhar." });
  assert.equal(r.status, 200); assert.deepEqual([r.corpo.nome, r.corpo.segmento, r.corpo.telefone, r.corpo.email, r.corpo.conta], ["Mercado Sol", "atacado", "(11) 3000-0000", "oi@loja.com", "ativa"]);
  const nega = async (corpo, texto) => { const x = await n.patch("/v1/empresa", corpo); assert.equal(x.status, 400, JSON.stringify(corpo)); if (texto) assert.equal(x.corpo.message, texto); };
  await nega({ nome: "" }, "Escreva pelo menos 2 letras."); await nega({ nome: "x".repeat(41) }, "Use até 40 letras."); await nega({ sobre: "curto" }, "Escreva pelo menos 10 letras."); await nega({ sobre: "x".repeat(161) });
  await nega({ telefone: "123" }, "Use o DDD e o número. Exemplo: (11) 3000-0000"); await nega({ segmento: "banco" }); await nega({});
  for (const campo of ["razao", "cnpj", "desde", "procuracao", "situacao", "conta", "limite"]) await nega({ [campo]: "x" });
  assert.equal((await n.patch("/v1/empresa", { sobre: "" })).status, 200, "vazio apaga"); await empresa.reload(); assert.equal(empresa.razao, "Mercado Ltda");
  assert.deepEqual((await Auditoria.findOne({ where: { acao: "empresa.dados" } })).detalhe.campos.includes("nome"), true);
});
test("cobrança: todas as opções, em reais na tela e centavos no banco", async () => {
  const { n, empresa } = await novaEmpresa(); const tudo = { emailFatura: "fin@loja.com", pagamento: "pix", pedido: "PO-99", limite: "5000", separar: true, autoHoras: "48", modo: "saldo" };
  assert.deepEqual((await n.patch("/v1/empresa/cobranca", tudo)).corpo, tudo); await empresa.reload(); assert.equal(empresa.limiteCentavos, 500000);
  assert.equal((await n.patch("/v1/empresa/cobranca", { limite: "0" })).corpo.limite, "0");
  for (const ruim of [{ autoHoras: "12" }, { modo: "fiado" }, { limite: "-5" }, { limite: "1.5" }, { pedido: "x".repeat(31) }, { emailFatura: "" }, { separar: "sim" }, {}]) assert.equal((await n.patch("/v1/empresa/cobranca", ruim)).status, 400, JSON.stringify(ruim));
});
test("papéis: cada um só mexe no que pode, e outro tipo de conta não entra", async () => {
  const { empresa, unidades: [u], gestor } = await novaEmpresa(); const [ger, fin, a] = [await novoGestor(empresa, "gerente"), await novoGestor(empresa, "financeiro"), await novoAutonomo()];
  const rotas = [["patch", "", { nome: "Novo" }], ["post", "/unidades", { nome: "Sul", endereco: RUA }], ["patch", `/unidades/${u.id}`, { nome: "Sul" }], ["delete", `/unidades/${u.id}`], ["post", "/gestores", ANA], ["patch", `/gestores/${gestor.id}`, { nome: "Outro" }], ["delete", `/gestores/${gestor.id}`, { senha: SENHA }], ["post", `/gestores/${gestor.id}/convite`]];
  for (const [m, c, b] of rotas) { for (const g of [ger, fin]) assert.equal((await g.n[m](`/v1/empresa${c}`, b)).status, 403, `${m} ${c}`); assert.equal((await a.n[m](`/v1/empresa${c}`, b)).status, 401); assert.equal((await navegador()[m](`/v1/empresa${c}`, b)).status, 401); }
  assert.equal((await ger.n.patch("/v1/empresa/cobranca", { separar: true })).status, 403); assert.equal((await fin.n.patch("/v1/empresa/cobranca", { separar: true })).status, 200);
  assert.equal((await ger.n.get("/v1/empresa/gastos.csv")).status, 403); assert.equal((await fin.n.get("/v1/empresa/gastos.csv")).status, 200);
  for (const g of [ger, fin]) assert.equal((await g.n.get("/v1/empresa")).status, 200);
  await empresa.update({ situacao: "desativada", motivo: "Documento vencido" }); const r = await ger.n.get("/v1/empresa"); assert.deepEqual([r.corpo.conta, r.corpo.contaMotivo], ["desativada", "Documento vencido"]); assert.equal((await fin.n.patch("/v1/empresa/cobranca", { separar: true })).status, 403);
});
test("unidades: cria e edita, com nome único, CEP e fuso do lugar", async () => {
  const { n, empresa, unidades: [centro] } = await novaEmpresa(), outra = await novaEmpresa();
  const r = await n.post("/v1/empresa/unidades", { nome: " Vila Nova ", cep: "01001-000", endereco: RUA, chegada: "Pela lateral." });
  assert.equal(r.status, 201); assert.deepEqual(r.corpo, { id: r.corpo.id, nome: "Vila Nova", cep: "01001-000", endereco: RUA, chegada: "Pela lateral." });
  assert.deepEqual(["AM", "AC", "SP", ""].map(fusoDoEstado), ["America/Manaus", "America/Rio_Branco", "America/Sao_Paulo", "America/Sao_Paulo"]);
  const manaus = await Unidade.findByPk(r.corpo.id); await manaus.update({ fuso: "America/Manaus" }); await n.patch(`/v1/empresa/unidades/${manaus.id}`, { cep: "01001-000", nome: "Vila Nova" }); await manaus.reload(); assert.equal(manaus.fuso, "America/Manaus", "CEP igual não mexe no fuso"); await n.patch(`/v1/empresa/unidades/${manaus.id}`, { cep: "01002-000" }); await manaus.reload(); assert.equal(manaus.fuso, "America/Sao_Paulo");
  const nega = async (corpo, status, texto, campo) => { const x = await n.post("/v1/empresa/unidades", { nome: "Sul", endereco: RUA, ...corpo }); assert.deepEqual([x.status, x.corpo.message, x.corpo.campo], [status, texto, campo]); };
  await nega({ nome: "CENTRO" }, 409, "Já existe uma unidade com este nome.", "nome"); await nega({ nome: "x" }, 400, "Escreva o nome da unidade.", "nome"); await nega({ nome: "x".repeat(25) }, 400, "Use até 24 letras.", "nome");
  await nega({ cep: "123" }, 400, "O CEP tem 8 números.", "cep"); await nega({ cep: "99999-999" }, 400, "Este CEP não existe. Confira os números.", "cep"); await nega({ endereco: "Rua" }, 400, "Escreva a rua, o número e o bairro.", "endereco");
  fora.cepFora = true; assert.equal((await n.post("/v1/empresa/unidades", { nome: "Sul", cep: "02002-000", endereco: RUA })).status, 201, "consulta fora do ar não impede"); fora.cepFora = false;
  await centro.update({ latitude: 1, longitude: 1 }); const e = await n.patch(`/v1/empresa/unidades/${centro.id}`, { nome: "centro", chegada: "Portão 2" }); assert.deepEqual([e.status, e.corpo.nome, e.corpo.endereco], [200, "centro", "Rua Exemplo, 100"]);
  await centro.reload(); assert.equal(centro.latitude, 1); await n.patch(`/v1/empresa/unidades/${centro.id}`, { endereco: RUA }); await centro.reload(); assert.equal(centro.latitude, null);
  assert.equal((await n.patch(`/v1/empresa/unidades/${centro.id}`, { nome: "Vila Nova" })).status, 409); assert.equal((await outra.n.patch(`/v1/empresa/unidades/${centro.id}`, { nome: "Minha" })).status, 404); assert.equal((await n.patch("/v1/empresa/unidades/123", { nome: "Oi" })).status, 400);
  const juntas = await Promise.all([1, 2, 3].map(() => n.post("/v1/empresa/unidades", { nome: "Norte", endereco: RUA }))); assert.deepEqual(juntas.map((x) => x.status).sort(), [201, 409, 409]);
  const chave = { "idempotency-key": "u1" }, corpo = { nome: "Leste", endereco: RUA }; const [x, y] = [await n.post("/v1/empresa/unidades", corpo, chave), await n.post("/v1/empresa/unidades", corpo, chave)]; assert.deepEqual(y.corpo, x.corpo); assert.equal(await Unidade.count({ where: { nome: "Leste" } }), 1);
});
test("remover unidade: nunca a última, nem com missão aberta, saldo ou recarga esperando", async () => {
  const { n, empresa, unidades: [centro, vila] } = await novaEmpresa({ unidades: ["Centro", "Vila"] }), outra = await novaEmpresa(); const del = () => n.delete(`/v1/empresa/unidades/${vila.id}`);
  const { gestor: daVila } = await novoGestor(empresa, "gerente", vila.id);
  const [m1, m2] = [await novaMissao({ empresa, unidade: vila }), await novaMissao({ empresa, unidade: vila, emHoras: -1 })]; await novaMissao({ empresa, unidade: vila, emHoras: -30 });
  assert.equal((await del()).corpo.message, "Para remover, espere terminar ou cancele 2 missões abertas aqui."); await m1.update({ canceladaEm: agora() }); assert.equal((await del()).corpo.message, "Para remover, espere terminar ou cancele a missão aberta aqui."); await m2.update({ canceladaEm: agora() });
  const saldo = (centavos, chave) => sequelize.transaction((t) => lancar({ unidadeId: vila.id, tipo: centavos > 0 ? "recarga" : "missao", centavos, texto: "x", chave }, t));
  await saldo(5000, "a"); assert.equal((await del()).corpo.error, "com-saldo"); await saldo(-5000, "b");
  const c = await Cobranca.create({ empresaId: empresa.id, unidadeId: vila.id, metodo: "pix", centavos: 5000, venceEm: daqui({ dias: 1 }) }); assert.equal((await del()).corpo.error, "recarga-aberta"); await c.update({ situacao: "cancelada" });
  assert.equal((await outra.n.delete(`/v1/empresa/unidades/${vila.id}`)).status, 404);
  // 26/12/2026: remover a unidade fazia quem cuidava só dela ver todas as outras.
  const presa = await del(); assert.deepEqual([presa.status, presa.corpo.error], [422, "com-gestor"]); assert.match(presa.corpo.message, /cuida só desta unidade/); await daVila.reload(); assert.equal(daVila.unidadeId, vila.id);
  const convite = (await n.post("/v1/empresa/gestores", { nome: "Bruna Dias", email: "bruna@exemplo.com", papel: "gerente", unidade: vila.id })).corpo; assert.match((await del()).corpo.message, /^2 gestores cuidam/);
  assert.equal((await n.delete(`/v1/empresa/gestores/${convite.id}`)).status, 204); assert.equal((await n.patch(`/v1/empresa/gestores/${daVila.id}`, { unidade: centro.id })).status, 200);
  assert.equal((await del()).status, 204); assert.equal((await del()).status, 404); await daVila.reload(); assert.equal(daVila.unidadeId, centro.id);
  assert.equal((await n.delete(`/v1/empresa/unidades/${centro.id}`)).corpo.message, "A empresa precisa de pelo menos uma unidade."); assert.equal((await n.post("/v1/empresa/unidades", { nome: "Vila", endereco: RUA })).status, 201, "o nome fica livre");
  const [a, b] = await Unidade.findAll({ where: { empresaId: empresa.id, removidaEm: null } }); const rs = await Promise.all([a, b].map((u) => n.delete(`/v1/empresa/unidades/${u.id}`))); assert.deepEqual(rs.map((r) => r.status).sort(), [204, 422], "duas remoções juntas deixam uma");
});
test("convite: cria, envia, reenvia invalidando o anterior, e a pessoa entra com o papel certo", async () => {
  const { n, unidades: [u], gestor } = await novaEmpresa(), outra = await novaEmpresa();
  const r = await n.post("/v1/empresa/gestores", { ...ANA, unidade: u.id }); assert.equal(r.status, 201); assert.deepEqual([r.corpo.nome, r.corpo.papel, r.corpo.unidade, r.corpo.convite], ["Ana Dias", "gerente", u.id, true]);
  assert(enviados.at(-1).texto.includes(r.corpo.link)); const velho = tokenDe(r.corpo.link);
  const nega = async (corpo, status, texto) => { const x = await n.post("/v1/empresa/gestores", { ...ANA, email: "novo@loja.com", ...corpo }); assert.equal(x.status, status); if (texto) assert.equal(x.corpo.message, texto); };
  await nega({ email: "ANA@loja.com" }, 409, "Este e-mail já tem acesso."); await nega({ email: gestor.email }, 409); await nega({ nome: "An" }, 400, "Escreva o nome."); await nega({ email: "x" }, 400); await nega({ papel: "dono" }, 400, "Convide como gerente ou financeiro."); await nega({ unidade: outra.unidades[0].id }, 404);
  const de = await n.post(`/v1/empresa/gestores/${r.corpo.id}/convite`); assert.equal(de.status, 200); const novo = tokenDe(de.corpo.link); assert.notEqual(novo, velho);
  assert.equal((await navegador().get(`/v1/convites/${velho}`)).corpo.situacao, "invalido"); const ana = navegador(); assert.equal((await ana.post(`/v1/convites/${novo}/aceitar`, { nome: "Ana Dias", senha: SENHA, aceite: VERSAO_LEGAL })).status, 201);
  assert.equal((await n.post(`/v1/empresa/gestores/${r.corpo.id}/convite`)).corpo.error, "convite-usado"); assert.equal((await ana.patch("/v1/empresa", { nome: "Meu" })).status, 403);
  assert.equal((await outra.n.post(`/v1/empresa/gestores/${r.corpo.id}/convite`)).status, 404);
  const juntos = await Promise.all([1, 2].map(() => n.post("/v1/empresa/gestores", { ...ANA, email: "duas@loja.com" }))); assert.deepEqual(juntos.map((x) => x.status).sort(), [201, 409]);
});
test("o link do convite não fica guardado na repetição", async () => {
  const { n } = await novaEmpresa(), chave = { "idempotency-key": "g1" }; const [x, y] = [await n.post("/v1/empresa/gestores", ANA, chave), await n.post("/v1/empresa/gestores", ANA, chave)];
  assert.deepEqual([x.status, y.status, y.corpo.id, y.corpo.link], [201, 201, x.corpo.id, undefined]); assert(x.corpo.link); assert.equal(await Gestor.count({ where: { email: ANA.email } }), 1);
  const [[l]] = await sequelize.query("SELECT corpo::text AS c FROM idempotencias WHERE chave = 'g1'"); assert(!l.c.includes(tokenDe(x.corpo.link))); assert.equal(enviados.filter((e) => e.para === ANA.email).length, 1);
});
test("editar gestor: papel e unidade valem na hora; o e-mail de quem entrou é dele", async () => {
  const { n, empresa, unidades: [centro, vila] } = await novaEmpresa({ unidades: ["Centro", "Vila"] }); const ger = await novoGestor(empresa, "gerente"); const url = `/v1/empresa/gestores/${ger.gestor.id}`;
  assert.equal((await ger.n.get("/v1/empresa")).corpo.unidades.length, 2); assert.equal((await n.patch(url, { unidade: vila.id })).corpo.unidade, vila.id); assert.deepEqual((await ger.n.get("/v1/empresa")).corpo.unidades.map((u) => u.id), [vila.id]);
  await n.patch(url, { papel: "financeiro" }); assert.equal((await ger.n.get("/v1/empresa/saldo")).status, 200); assert.equal((await ger.n.patch("/v1/empresa/cobranca", { separar: true })).status, 403, "cuida de uma unidade só");
  assert.equal((await n.patch(url, { unidade: "" })).status, 200); assert.equal((await ger.n.patch("/v1/empresa/cobranca", { separar: true })).status, 200); assert.equal((await n.patch(url, { email: "outro@loja.com" })).corpo.error, "email-da-pessoa"); assert.equal((await n.patch(url, { email: ger.conta.email, nome: "Rui Tavares" })).corpo.nome, "Rui Tavares", "a tela envia o e-mail igual junto");
  const dono = await n.patch(url, { papel: "dono", unidade: centro.id }); assert.deepEqual([dono.corpo.papel, dono.corpo.unidade], ["dono", ""], "responsável cuida de todas"); assert.equal((await ger.n.patch("/v1/empresa", { nome: "Loja Nova" })).status, 200);
  const conv = (await n.post("/v1/empresa/gestores", ANA)).corpo; assert.equal((await n.patch(`/v1/empresa/gestores/${conv.id}`, { papel: "dono" })).corpo.message, "Só quem já entrou pode virar Responsável.");
  const troca = await n.patch(`/v1/empresa/gestores/${conv.id}`, { email: "certo@loja.com" }); assert.notEqual(tokenDe(troca.corpo.link), tokenDe(conv.link)); assert.equal(enviados.at(-1).para, "certo@loja.com"); assert.equal((await navegador().get(`/v1/convites/${tokenDe(conv.link)}`)).corpo.situacao, "invalido");
});
test("sempre resta um responsável que já entrou, mesmo com dois pedidos juntos", async () => {
  const { n, empresa, gestor, conta } = await novaEmpresa(); await comSenha({ conta }); const url = `/v1/empresa/gestores/${gestor.id}`;
  await n.post("/v1/empresa/gestores", ANA); assert.equal((await n.patch(url, { papel: "gerente" })).corpo.error, "unico-responsavel"); assert.equal((await tirar(n, gestor.id)).corpo.error, "unico-responsavel");
  const b = await comSenha(await novoGestor(empresa, "dono")); await b.conta.update({ situacao: "desativada" }); assert.equal((await tirar(n, gestor.id)).corpo.error, "unico-responsavel", "responsável desativado não conta"); await b.conta.update({ situacao: "ativa" });
  const rs = await Promise.all([tirar(n, b.gestor.id), tirar(b.n, gestor.id)]); assert.equal(rs.filter((r) => r.status === 204).length, 1, JSON.stringify(rs.map((r) => r.status))); assert.equal(await Gestor.count({ where: { empresaId: empresa.id, papel: "dono", removidoEm: null } }), 1);
  const outra = await novaEmpresa(), c = await novoGestor(outra.empresa, "dono"); const desce = await Promise.all([outra.n.patch(`/v1/empresa/gestores/${outra.gestor.id}`, { papel: "gerente" }), c.n.patch(`/v1/empresa/gestores/${c.gestor.id}`, { papel: "gerente" })]); assert.deepEqual(desce.map((r) => r.status).sort(), [200, 422]);
});
test("remover gestor: pede a senha, derruba as sessões e cancela o convite", async () => {
  const { n, empresa, conta } = await novaEmpresa(); await comSenha({ conta }); const ger = await novoGestor(empresa, "gerente"), outra = await novaEmpresa();
  assert.deepEqual((await n.delete(`/v1/empresa/gestores/${ger.gestor.id}`, {})).corpo, { error: "dado-invalido", message: "Digite a sua senha.", campo: "senha" }); assert.equal((await tirar(n, ger.gestor.id, "errada-123")).corpo.error, "senha-incorreta"); assert.equal((await ger.n.get("/v1/empresa")).status, 200);
  assert.equal((await tirar(outra.n, ger.gestor.id)).status, 404); assert.equal((await tirar(n, ger.gestor.id)).status, 204); assert.equal((await ger.n.get("/v1/empresa")).status, 401); assert.equal(await Sessao.count({ where: { contaId: ger.conta.id, encerradaEm: null } }), 0); assert.equal((await tirar(n, ger.gestor.id)).status, 404);
  const conv = (await n.post("/v1/empresa/gestores", ANA)).corpo; assert.equal((await n.delete(`/v1/empresa/gestores/${conv.id}`)).status, 204, "cancelar convite não pede senha"); assert.equal((await navegador().get(`/v1/convites/${tokenDe(conv.link)}`)).corpo.situacao, "cancelado");
  assert.equal((await n.post("/v1/empresa/gestores", ANA)).status, 201, "dá para convidar de novo"); assert.equal(await Auditoria.count({ where: { acao: "gestor.remover" } }), 2);
});
test("base: tudo o que a tela lê, só o alcance do gestor, e sem crescer com o volume", async () => {
  const { n, empresa, gestor, unidades } = await novaEmpresa({ unidades: ["Centro", "Vila"], limiteCentavos: 200000 }), [a, b] = [await novoAutonomo(), await novoAutonomo()];
  await Relacao.bulkCreate([{ empresaId: empresa.id, contaId: a.conta.id, tipo: "favorito" }, { empresaId: empresa.id, contaId: b.conta.id, tipo: "bloqueado" }, { empresaId: empresa.id, contaId: b.conta.id, tipo: "escondida" }]);
  const { corpo } = await n.get("/v1/empresa"); assert.deepEqual([corpo.quem, corpo.limite, corpo.favorites, corpo.blocked, corpo.foto, corpo.desde, corpo.gestores.length], [gestor.id, "2000", [a.conta.id], [b.conta.id], "", "2026-01-01", 1]);
  for (const campo of ["nome", "razao", "cnpj", "telefone", "email", "segmento", "sobre", "foto", "fotoBase", "fotoCorte", "unidades", "gestores", "emailFatura", "pagamento", "pedido", "limite", "separar", "autoHoras", "modo", "conta", "contaMotivo", "desde", "procuracao", "quem"]) assert(campo in corpo, campo);
  assert(!JSON.stringify(corpo).includes("escondida")); assert(!/hash/i.test(JSON.stringify(corpo)));
  const daVila = await novoGestor(empresa, "gerente", unidades[1].id), doCentro = await novoGestor(empresa, "gerente", unidades[0].id); const visto = (await daVila.n.get("/v1/empresa")).corpo;
  assert.deepEqual(visto.unidades.map((u) => u.nome), ["Vila"]); assert.deepEqual(visto.gestores.map((g) => g.id), [gestor.id, daVila.gestor.id]); assert(!visto.gestores.some((g) => g.id === doCentro.gestor.id));
  const eu = await Gestor.findByPk(gestor.id, { include: { model: Empresa, as: "empresa" } }); const pouco = await consultas(() => empresaBase(eu)); assert(pouco > 3);
  await Unidade.bulkCreate(Array.from({ length: 300 }, (_, i) => ({ empresaId: empresa.id, nome: `U${i}`, endereco: RUA, cep: "", chegada: "" }))); await Gestor.bulkCreate(Array.from({ length: 300 }, (_, i) => ({ empresaId: empresa.id, nome: `G${i}`, email: `g${i}@x.com`, papel: "gerente" })));
  assert.equal(await consultas(() => empresaBase(eu)), pouco); assert.equal((await n.get("/v1/empresa")).corpo.unidades.length, 302);
});
test("avaliações da empresa: 'agora não' não conta, a unidade limita, e a empresa contesta", async () => {
  const { n, empresa, unidades: [centro, vila] } = await novaEmpresa({ unidades: ["Centro", "Vila"] }), outra = await novaEmpresa(), a = await novoAutonomo(); const ids = [];
  for (const [u, nota] of [[centro, 5], [centro, 0], [vila, 2]]) { const m = await novaMissao({ empresa, unidade: u, emHoras: -30, pessoas: [[a.conta, "finalizada", { notaLoja: nota, notaLojaTexto: "Oi" }]] }); ids.push((await Participacao.findOne({ where: { missaoId: m.id } })).id); }
  const { corpo } = await n.get("/v1/empresa/avaliacoes"); assert.deepEqual([corpo.total, corpo.resumo.media, corpo.resumo.distribuicao[5]], [2, 3.5, 1]); assert.deepEqual([corpo.itens[0].who, corpo.itens[0].name, corpo.itens[0].text], [a.conta.id, a.autonomo.nome, "Oi"]);
  const daVila = await novoGestor(empresa, "gerente", vila.id); assert.deepEqual((await daVila.n.get("/v1/empresa/avaliacoes")).corpo.itens.map((i) => i.id), [ids[2]]); assert.equal((await daVila.n.get(`/v1/empresa/avaliacoes?unidade=${centro.id}`)).status, 404); assert.equal((await n.get(`/v1/empresa/avaliacoes?unidade=${centro.id}`)).corpo.total, 1); assert.equal((await outra.n.get("/v1/empresa/avaliacoes")).corpo.total, 0);
  const url = `/v1/avaliacoes/${ids[2]}/contestacao`, corpo2 = { motivo: "O comentário ofende alguém" }; assert.equal((await daVila.n.post(url, corpo2)).status, 403); assert.equal((await outra.n.post(url, corpo2)).status, 404); assert.equal((await n.post(url, { motivo: "Fui tratado mal" })).status, 400, "motivo do outro lado");
  assert.equal((await n.post(url, corpo2)).status, 201); assert.equal((await n.post(url, corpo2)).status, 409); assert.equal((await a.n.get("/v1/autonomo/avaliacoes")).corpo.total, 0, "a pessoa não vê a contestação da loja"); assert.equal((await n.get("/v1/empresa/avaliacoes?estrelas=3")).corpo.itens[0].contestacao.situacao, "analise"); assert.equal((await n.delete(url)).status, 204);
});
test("planilha de gastos: colunas do front, conta certa e nada que vire fórmula", async () => {
  const { n, empresa, unidades: [u, vila] } = await novaEmpresa({ unidades: ["Centro", "Vila"] }), a = await novoAutonomo({ nome: '=SOMA("x")' }), b = await novoAutonomo();
  const m = await novaMissao({ empresa, unidade: u, emHoras: -30, taxaPct: 10, pessoas: [[a.conta, "finalizada", { valorCentavos: 7633, horasOkEm: agora() }], [b.conta, "analise", { acerto: { hours: 2.5 } }]] }); await novaMissao({ empresa, unidade: vila, emHoras: -30, taxaPct: 0, pessoas: [[b.conta, "finalizada"], [a.conta, "falta"]] }); await novaMissao({ empresa, unidade: u, emHoras: -30, canceladaEm: agora(), pessoas: [[b.conta, "finalizada"]] });
  const r = await n.get("/v1/empresa/gastos.csv"); assert.match(r.cabecalhos.get("content-type"), /text\/csv/); const texto = r.corpo.toString("utf8"); assert(texto.startsWith("\ufeffData;Unidade;Função;Pessoa;Horário;Pessoa recebe;Taxa do Ponto União;Total;Horas confirmadas\r\n"));
  const linhas = texto.split("\r\n").slice(1); assert.equal(linhas.length, 3); assert(linhas.some((l) => l.includes(`"'=SOMA(""x"")"`) && l.includes('"76,33";"7,63";"83,96";"Sim"'))); assert(linhas.some((l) => l.includes('"50,00";"5,00";"55,00";"Não"'))); assert(linhas.some((l) => l.includes('"Vila"') && l.includes('"80,00"')), "sem registro vale o combinado");
  assert.equal((await n.get(`/v1/empresa/gastos.csv?mes=${m.dia.slice(0, 7)}&unidade=${vila.id}`)).corpo.toString().split("\r\n").length, 2); assert.equal((await n.get("/v1/empresa/gastos.csv?mes=2020-01")).corpo.toString().split("\r\n").length, 1); assert.equal((await n.get("/v1/empresa/gastos.csv?mes=2026-13")).status, 400);
  const fin = await novoGestor(empresa, "financeiro", vila.id); assert.equal((await fin.n.get("/v1/empresa/gastos.csv")).corpo.toString().split("\r\n").length, 2);
});
test("a tela do convite mostra a logo, só enquanto ele vale", async () => {
  const { n, empresa } = await novaEmpresa(); const { default: sharp } = await import("sharp"); const conv = (await n.post("/v1/empresa/gestores", ANA)).corpo, url = `/v1/fotos/convite/${tokenDe(conv.link)}/128`;
  assert.equal((await navegador().get(url)).status, 404); await n.put("/v1/empresa/foto", await sharp({ create: { width: 300, height: 300, channels: 3, background: "#0a0" } }).png().toBuffer()); assert.equal((await navegador().get(url)).status, 200); assert.match((await n.get("/v1/empresa")).corpo.foto, /^\/v1\/fotos\/empresa\//);
  await n.delete(`/v1/empresa/gestores/${conv.id}`); assert.equal((await navegador().get(url)).status, 404); assert.equal((await navegador().get("/v1/fotos/convite/errado/128")).status, 404); assert(empresa.id);
});
