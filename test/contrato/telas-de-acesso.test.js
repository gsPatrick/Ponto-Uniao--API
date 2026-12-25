/** O que a tela de acesso e o cadastro precisam da API: cada situação com o código, o campo e o texto que a tela usa. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { Cadastro, Conta, Empresa, Gestor } from "../../src/models/index.js";
import { novoConvite } from "../../src/features/convites/convites-criar.service.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { adiantar } from "../../src/utils/relogio.js";
import { CNPJ, CPF, CPF2, SENHA, codigoPara, contaNova, descer, fora, limpar, navegador, novaEmpresa, novaEquipe, novoGestor, subir } from "../apoio/index.js";
import { VERSAO_LEGAL } from "../../src/config/regras.js";

before(subir); after(descer); beforeEach(limpar);
const MIN = 6e4;
const foto = () => sharp({ create: { width: 80, height: 60, channels: 3, background: "#f73" } }).jpeg().toBuffer();
const recusa = (r, status, codigo, campo) => assert.deepEqual([r.status, r.corpo.error, r.corpo.campo], [status, codigo, campo], JSON.stringify(r.corpo));
const entrar = (email, extra = {}, n = navegador()) => n.post("/v1/acesso/entrar", { email, senha: SENHA, ...extra });
const comSenha = async (conta) => conta.update({ senhaHash: await guardarSenha(SENHA) });

/* Os rascunhos de services/onboarding.js do front, sem o que é só da tela (novoNome, novoEmail, novoPapel) nem o que só o servidor muda. */
const LUGAR = { cep: "01001-000", rua: "Praça da Sé", numero: "1", complemento: "", bairro: "Sé", cidade: "São Paulo", uf: "SP", cepVisto: "01001-000", cepLido: true };
const PESSOA = { max: 6, nome: "Ana Souza Lima", nascimento: "10/05/1995", celular: "(11) 90000-0000", mae: "", semMae: true, contatoNome: "", contatoTelefone: "", ...LUGAR, documento: "rg", funcoes: [], distancia: "5", dias: [], transporte: "", experiencias: [], pixTipo: "cpf", pixChave: "", pixCelular: null, pixEmail: null };
const LOJA = { max: 6, nome: "Mercado Modelo", segmento: "mercado", telefone: "(11) 3000-0000", respNome: "Sônia Prates", respCpf: CPF, respCelular: "(11) 90000-0000", vinculo: "socio", unidade: "Centro", chegada: "", ...LUGAR, gestores: [{ id: "g1", nome: "Rui Tavares", email: "rui@exemplo.com", papel: "gerente", unidade: "", convite: true }], emailFatura: null, pagamento: "boleto", limite: "0", pedido: "" };

async function mandar(n, papel) { const { corpo } = await n.post("/v1/cadastro/arquivos", { papel }); return n.put(corpo.enviarPara, await foto()); }
async function enviada() {
  const { n } = await contaNova(); await n.patch("/v1/cadastro", PESSOA);
  for (const p of ["frente", "verso", "selfie"]) await mandar(n, p);
  assert.equal((await n.post("/v1/cadastro/enviar")).status, 200);
  const eq = await novaEquipe(); const { contaId: id } = await Cadastro.findOne();
  return { n, id, decidir: (corpo) => eq.n.post(`/v1/equipe/cadastros/${id}/decisao`, corpo), eq };
}

test("os rascunhos do front entram inteiros e voltam com os mesmos nomes", async () => {
  for (const [tipo, email, rascunho] of [["autonomo", "a@exemplo.com", PESSOA], ["empresa", "b@exemplo.com", LOJA]]) {
    const { n } = await contaNova({ tipo, email });
    const r = await n.patch("/v1/cadastro", rascunho); assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const { respCpf, ...resto } = rascunho;
    for (const [k, v] of Object.entries(resto)) assert.deepEqual(r.corpo[k], v, k);
    if (respCpf) assert.equal(r.corpo.respCpf, "•••.982.247-••");
    for (const k of ["status", "email", "itens", "motivo", "motivos", "corrigir", "revisao", "enviadoEm", "arquivos"]) assert(k in r.corpo, k);
  }
});
test("mesma senha nas duas contas: pergunta em qual entrar, sem abrir sessão", async () => {
  await contaNova(); await contaNova({ tipo: "empresa" });
  const n = navegador(); const r = await entrar("ana@exemplo.com", {}, n);
  assert.deepEqual([r.status, r.corpo], [200, { escolher: ["autonomo", "empresa"] }]); assert.equal(n.cookies.size, 0);
  for (const tipo of r.corpo.escolher) assert.equal((await entrar("ana@exemplo.com", { tipo })).corpo.tipo, tipo);
  await Conta.update({ senhaHash: await guardarSenha("outra-senha-1") }, { where: { tipo: "gestor" } });
  assert.equal((await entrar("ana@exemplo.com")).corpo.tipo, "autonomo", "senhas diferentes: a senha já diz qual é");
});
test("quem saiu da empresa não cai em um cadastro que não existe", async () => {
  const { empresa } = await novaEmpresa(); const g = await novoGestor(empresa, "gerente"); await comSenha(g.conta);
  assert.equal((await entrar(g.conta.email)).corpo.destino, "area");
  await g.gestor.update({ removidoEm: new Date() });
  const n = navegador(); recusa(await entrar(g.conta.email, {}, n), 403, "sem-empresa"); assert.equal(n.cookies.size, 0);
  recusa(await entrar(g.conta.email, { senha: "errada-123" }), 401, "senha-incorreta");
});
test("a entrada diz a situação da empresa, e não só a da pessoa", async () => {
  const { empresa, conta } = await novaEmpresa(); await comSenha(conta);
  await empresa.update({ situacao: "desativada", motivo: "Motivo de teste." });
  const { corpo } = await entrar(conta.email);
  assert.deepEqual([corpo.destino, corpo.situacao, corpo.conta, corpo.contaMotivo], ["area", "ativa", "desativada", "Motivo de teste."]);
  const { n } = await contaNova(); await Conta.update({ situacao: "desativada", motivo: "Outro motivo." }, { where: { email: "ana@exemplo.com" } });
  const eu = (await n.get("/v1/acesso/eu")).corpo; assert.deepEqual([eu.conta, eu.contaMotivo], ["desativada", "Outro motivo."]);
  recusa(await n.get("/v1/cadastro"), 403, "conta-desativada");
});
test("CNPJ de empresa bloqueada ou desativada já tem conta: ela entra para pagar ou pedir revisão", async () => {
  const { empresa } = await novaEmpresa({ cnpj: "12ABC34501DE35" });
  for (const situacao of ["ativa", "bloqueada", "desativada"]) { await empresa.update({ situacao }); recusa(await navegador().post("/v1/acesso/cnpj", { cnpj: CNPJ }), 409, "cnpj-ocupado", "cnpj"); }
  await empresa.update({ encerramentoPedidoEm: new Date() });
  recusa(await navegador().post("/v1/acesso/cnpj", { cnpj: CNPJ }), 409, "conta-suspensa", "cnpj");
});
test("CPF de conta desativada já tem conta; e-mail confirmado não se repete", async () => {
  await contaNova(); await Conta.update({ situacao: "desativada" }, { where: {} });
  recusa(await navegador().post("/v1/acesso/cpf", { cpf: CPF }), 409, "cpf-ocupado", "cpf");
  recusa((await contaNova({ cpf: CPF2 })).r, 409, "email-ocupado", "email");
});
test("código vencido diz que venceu, também com duas contas no mesmo e-mail", async () => {
  await contaNova(); await contaNova({ tipo: "empresa" }); adiantar(MIN);
  const n = navegador(); await n.post("/v1/acesso/codigo", { email: "ana@exemplo.com", uso: "senha" });
  const conferir = (code) => n.post("/v1/acesso/codigo/conferir", { email: "ana@exemplo.com", uso: "senha", code });
  const certo = codigoPara("ana@exemplo.com"); recusa(await conferir(certo === "000000" ? "000001" : "000000"), 400, "codigo-incorreto", "code");
  adiantar(12 * MIN); recusa(await conferir(certo), 410, "codigo-venceu");
});
test("texto comprido da Receita é cortado no limite da tela, e a etapa salva", async () => {
  const antes = globalThis.fetch; const longo = "PALAVRA ".repeat(40).trim();
  globalThis.fetch = async (u, o) => (String(u).includes("/cnpj/") ? new Response(JSON.stringify({ razao_social: longo, nome_fantasia: longo, descricao_situacao_cadastral: "ATIVA", cep: "01001000", logradouro: longo, complemento: longo, numero: "1", bairro: "SE", municipio: "SAO PAULO", uf: "SP" })) : antes(u, o));
  try {
    const { n } = await contaNova({ tipo: "empresa", cnpj: "11.444.777/0001-61" });
    const c = (await n.get("/v1/cadastro")).corpo; assert(c.nome.length <= 40 && c.complemento.length <= 60 && c.rua.length <= 120);
    assert.equal((await n.patch("/v1/cadastro", { nome: c.nome, razao: c.razao, rua: c.rua, complemento: c.complemento })).status, 200);
  } finally { globalThis.fetch = antes; }
});
test("corrigir: motivo por item, arquivo ou etapa, e some depois do envio", async () => {
  const { n, id, decidir, eq } = await enviada();
  recusa(await decidir({ decisao: "corrigir", motivo: "Falta pouco, veja abaixo.", corrigir: ["contrato"] }), 400, "dado-invalido", "corrigir");
  recusa(await decidir({ decisao: "corrigir", motivo: "Falta pouco, veja abaixo.", corrigir: ["selfie"], motivos: { verso: "Cortado." } }), 400, "dado-invalido", "motivos");
  const motivos = { selfie: "Ficou escura.", dados: "O nome não é o do documento." };
  assert.equal((await decidir({ decisao: "corrigir", motivo: "Falta pouco, veja abaixo.", corrigir: ["selfie", "verso", "dados"], motivos })).status, 200);
  const c = (await n.get("/v1/cadastro")).corpo;
  assert.deepEqual([c.status, c.corrigir, c.motivos, c.itens.map((i) => i.pronto)], ["corrigir", ["selfie", "verso", "dados"], motivos, [true, false, false, false]]);
  assert.deepEqual((await eq.n.get(`/v1/equipe/cadastros/${id}`)).corpo.motivos, motivos);
  await n.patch("/v1/cadastro", { nome: "Ana Souza Lima Reis" }); await mandar(n, "selfie");
  recusa(await n.post("/v1/cadastro/enviar"), 422, "cadastro-incompleto", "verso");
  await mandar(n, "verso"); const r = (await n.post("/v1/cadastro/enviar")).corpo;
  assert.deepEqual([r.status, r.corrigir, r.motivos, r.motivo], ["analise", [], {}, ""]); assert(r.enviadoEm);
  recusa(await n.patch("/v1/cadastro", { nome: "X" }), 422, "cadastro-fechado"); recusa(await n.post("/v1/cadastro/arquivos", { papel: "selfie" }), 422, "cadastro-fechado"); recusa(await n.post("/v1/cadastro/revisao"), 422, "cadastro-fechado"); recusa(await n.post("/v1/cadastro/entrar"), 422, "cadastro-pendente");
});
test("só uma etapa para rever: envia sem pedir arquivo de novo", async () => {
  const { n, decidir } = await enviada();
  await decidir({ decisao: "corrigir", motivo: "O endereço está incompleto.", corrigir: ["endereco"] });
  recusa(await n.post("/v1/cadastro/arquivos", { papel: "nova" }), 400, "dado-invalido", "papel");
  await n.patch("/v1/cadastro", { numero: "100" }); assert.equal((await n.post("/v1/cadastro/enviar")).corpo.status, "analise");
});
test("o rascunho continua em outro aparelho, com os arquivos já enviados", async () => {
  const { n } = await contaNova(); await n.patch("/v1/cadastro", { nome: "Ana Souza", max: 3 }); await mandar(n, "frente");
  const outro = navegador(); assert.equal((await entrar("ana@exemplo.com", {}, outro)).corpo.destino, "cadastro");
  const c = (await outro.get("/v1/cadastro")).corpo; assert.deepEqual([c.nome, c.max, Object.keys(c.arquivos)], ["Ana Souza", 3, ["frente"]]);
  const a = c.arquivos.frente; assert.deepEqual(Object.keys(a).sort(), ["em", "endereco", "id", "papel", "tamanho", "tipo"]); assert.equal((await outro.get(a.endereco)).status, 200);
});
test("envio que cai no meio: pedir outro endereço e enviar de novo funciona", async () => {
  const { n } = await contaNova(); const um = (await n.post("/v1/cadastro/arquivos", { papel: "frente" })).corpo, dois = (await n.post("/v1/cadastro/arquivos", { papel: "frente" })).corpo;
  recusa(await n.put(um.enviarPara, await foto()), 404, "nao-existe"); assert.equal((await n.put(dois.enviarPara, await foto())).status, 200);
  recusa(await n.put(dois.enviarPara, await foto()), 409, "ja-enviado"); recusa(await mandarVazio(n), 400, "arquivo");
});
const mandarVazio = async (n) => { const { corpo } = await n.post("/v1/cadastro/arquivos", { papel: "verso" }); return n.put(corpo.enviarPara, Buffer.alloc(0)); };
test("convite para e-mail que já abre outra empresa avisa antes e não aceita; quem saiu pode voltar", async () => {
  const a = await novaEmpresa(), b = await novaEmpresa(); const g = await novoGestor(a.empresa, "gerente");
  const { token, campos } = novoConvite(); await Gestor.create({ empresaId: b.empresa.id, nome: "Rui Tavares", email: g.conta.email, papel: "gerente", ...campos });
  const n = navegador(), aceite = { nome: "Rui Tavares", senha: SENHA, aceite: VERSAO_LEGAL };
  assert.equal((await n.get(`/v1/convites/${token}`)).corpo.temConta, true);
  recusa(await n.post(`/v1/convites/${token}/aceitar`, aceite), 409, "email-ocupado");
  recusa(await n.post(`/v1/convites/${token}/aceitar`, { ...aceite, aceite: "0.0" }), 400, "dado-invalido", "aceite");
  await g.gestor.update({ removidoEm: new Date() });
  assert.equal((await n.get(`/v1/convites/${token}`)).corpo.temConta, undefined);
  assert.equal((await n.post(`/v1/convites/${token}/aceitar`, aceite)).corpo.destino, "area");
});
test("consulta de CNPJ fora do ar não impede criar a conta", async () => {
  fora.cnpjFora = true; const { n, r } = await contaNova({ tipo: "empresa", cnpj: "11.222.333/0001-81", nome: "Loja da Ana" });
  assert.equal(r.status, 200); assert.equal((await n.get("/v1/cadastro")).corpo.razao, "Loja da Ana"); assert.equal(await Empresa.count(), 0);
});
