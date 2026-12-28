import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { Arquivo, Auditoria, Autonomo, Cadastro, Conta, Empresa } from "../../../src/models/index.js";
import { enviados } from "../../../src/providers/email/index.js";
import { decifrarTexto, guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { CNPJ, CPF, SENHA, codigoPara, contaNova, descer, fora, limpar, navegador, subir } from "../../apoio/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

before(subir); after(descer); beforeEach(limpar);
const DIA = 864e5;
const foto = () => sharp({ create: { width: 80, height: 60, channels: 3, background: "#f73" } }).withExif({ IFD0: { Copyright: "onde-eu-moro" } }).jpeg().toBuffer();
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
const ENDERECO = { cep: "01001-000", rua: "Praça da Sé", numero: "1", complemento: "", bairro: "Sé", cidade: "São Paulo", uf: "SP", cepVisto: "01001-000", cepLido: true };
const PESSOA = { nome: "Ana Souza Lima", nascimento: "10/05/1995", celular: "(11) 90000-0000", mae: "Rita Souza", semMae: false, contatoNome: "", contatoTelefone: "", ...ENDERECO, documento: "rg", funcoes: ["caixa"], distancia: "5", dias: ["1"], transporte: "onibus", pixTipo: "cpf", max: 6 };
const EMPRESA = { nome: "Mercado Modelo", segmento: "mercado", telefone: "(11) 3000-0000", respNome: "Sônia Prates", respCpf: CPF, respCelular: "(11) 90000-0000", vinculo: "socio", unidade: "Centro", chegada: "Pela lateral", ...ENDERECO, gestores: [{ nome: "Rui Tavares", email: "rui@exemplo.com", papel: "gerente" }], emailFatura: null, pagamento: "boleto", limite: "2000", pedido: "", max: 6 };

async function enviarArquivo(n, papel, conteudo) {
  const { corpo } = await n.post("/v1/cadastro/arquivos", { papel });
  return n.put(corpo.enviarPara, conteudo ?? await foto());
}
async function equipe() {
  await Conta.create({ tipo: "equipe", email: "equipe@exemplo.com", senhaHash: await guardarSenha(SENHA), emailConfirmadoEm: new Date(), duasEtapas: true });
  const n = navegador();
  await n.post("/v1/acesso/entrar", { email: "equipe@exemplo.com", senha: SENHA, tipo: "equipe" });
  assert.equal((await n.post("/v1/acesso/codigo/conferir", { email: "equipe@exemplo.com", uso: "duasEtapas", tipo: "equipe", code: codigoPara("equipe@exemplo.com") })).status, 200);
  return n;
}
async function pessoaEnviada() {
  const { n } = await contaNova();
  await n.patch("/v1/cadastro", PESSOA);
  for (const p of ["frente", "verso", "selfie"]) assert.equal((await enviarArquivo(n, p)).status, 200);
  const r = await n.post("/v1/cadastro/enviar"); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return n;
}
const unico = async (eq, situacao) => (await eq.get(`/v1/equipe/cadastros?situacao=${situacao}`)).corpo.itens[0];

test("autônomo: rascunho, envio, aprovação e conta pronta", async () => {
  const n = await pessoaEnviada();
  const c = (await n.get("/v1/cadastro")).corpo;
  assert.equal(c.status, "analise"); assert.equal(c.cpf, "•••.982.247-••"); assert.equal(c.itens.length, 4);
  assert.equal((await n.patch("/v1/cadastro", { nome: "Outro Nome" })).status, 422, "em análise não muda");
  assert.equal((await n.post("/v1/cadastro/entrar")).status, 422);
  const eq = await equipe(); const { id } = await unico(eq, "analise");
  assert.equal((await eq.get(`/v1/equipe/cadastros/${id}`)).corpo.cpf, CPF);
  assert.equal((await eq.post(`/v1/equipe/cadastros/${id}/decisao`, { decisao: "aprovar" })).status, 200);
  assert.equal((await eq.post(`/v1/equipe/cadastros/${id}/decisao`, { decisao: "aprovar" })).status, 422);
  const [a, b] = await Promise.all([n.post("/v1/cadastro/entrar"), n.post("/v1/cadastro/entrar")]);
  assert.deepEqual([a.status, b.status, a.corpo.destino], [200, 200, "area"]);
  const feito = await Autonomo.findByPk(id);
  assert.equal(feito.nome, PESSOA.nome); assert.equal(decifrarTexto(feito.pixCifrado), "52998224725");
  assert.deepEqual((await Cadastro.findByPk(id)).dados, {});
  assert.equal((await n.get("/v1/conta/preferencias")).corpo.distancia, "5");
  assert(await Auditoria.count({ where: { acao: "cadastro.aprovar", alvo: id } }));
});
test("o servidor confere tudo de novo", async () => {
  const { n } = await contaNova();
  const falta = async (mudanca, campo) => { await n.patch("/v1/cadastro", { ...PESSOA, ...mudanca }); const r = await n.post("/v1/cadastro/enviar"); assert.deepEqual([r.status, r.corpo.campo], [422, campo]); };
  await falta({ nome: "Ana" }, "nome");
  await falta({ nascimento: "31/02/1990" }, "nascimento");
  await falta({ nascimento: `01/01/${new Date().getFullYear() - 17}` }, "nascimento");
  await falta({ celular: "(11) 3000-0000" }, "celular");
  await falta({ contatoNome: "Rita" }, "contatoTelefone");
  await falta({}, "frente");
  for (const p of ["frente", "verso", "selfie"]) await enviarArquivo(n, p);
  await falta({ pixTipo: "aleatoria", pixChave: "abc" }, "pixChave");
  await falta({ cep: "99999-999" }, "cep");
  assert.equal((await n.patch("/v1/cadastro", { status: "aprovado" })).status, 400, "ninguém aprova a si mesmo");
  fora.cepFora = true; await n.patch("/v1/cadastro", { ...PESSOA, cep: "20040-002" });
  assert.equal((await n.post("/v1/cadastro/enviar")).status, 200, "consulta fora do ar não prende");
});
test("corrigir pede arquivo novo; recusado pode pedir revisão", async () => {
  const n = await pessoaEnviada(); const eq = await equipe(); const { id } = await unico(eq, "analise");
  const decidir = (corpo) => eq.post(`/v1/equipe/cadastros/${id}/decisao`, corpo);
  assert.equal((await decidir({ decisao: "corrigir", motivo: "A selfie ficou escura.", corrigir: ["contrato"] })).status, 400);
  assert.equal((await decidir({ decisao: "corrigir", motivo: "A selfie ficou escura.", corrigir: ["selfie"] })).status, 200);
  const c = (await n.get("/v1/cadastro")).corpo; assert.deepEqual([c.status, c.itens.map((i) => i.pronto)], ["corrigir", [true, true, true, false]]);
  assert.equal((await n.post("/v1/cadastro/enviar")).corpo.campo, "selfie");
  assert.equal((await enviarArquivo(n, "nova")).corpo.papel, "selfie");
  assert.equal((await n.post("/v1/cadastro/enviar")).status, 200);
  await decidir({ decisao: "recusar", motivo: "O nome do documento é outro." });
  assert.equal((await n.post("/v1/cadastro/revisao")).corpo.revisao, true);
  assert.equal((await unico(eq, "revisao")).id, id);
  assert.equal((await n.delete("/v1/cadastro/revisao")).corpo.revisao, false);
  assert.equal((await decidir({ decisao: "aprovar" })).status, 422, "sem pedido de revisão, a recusa vale");
});
test("empresa: do cadastro ao convite aceito", async () => {
  const { n, r } = await contaNova({ tipo: "empresa", email: "sonia@exemplo.com" }); assert.equal(r.status, 200);
  assert.equal((await n.get("/v1/cadastro")).corpo.razao, "Mercado Modelo Ltda", "a Receita já preencheu");
  await n.patch("/v1/cadastro", EMPRESA);
  assert.equal((await n.get("/v1/cadastro")).corpo.respCpf, "•••.982.247-••");
  await n.patch("/v1/cadastro", { respCpf: "•••.982.247-••" });
  await enviarArquivo(n, "contrato", PDF); await enviarArquivo(n, "frente"); await enviarArquivo(n, "verso");
  await n.patch("/v1/cadastro", { vinculo: "procurador" }); assert.equal((await n.post("/v1/cadastro/enviar")).corpo.campo, "procuracao");
  await n.patch("/v1/cadastro", { vinculo: "socio" }); assert.equal((await n.post("/v1/cadastro/enviar")).status, 200);
  const eq = await equipe(); await eq.post(`/v1/equipe/cadastros/${(await unico(eq, "analise")).id}/decisao`, { decisao: "aprovar" });
  assert.equal((await n.post("/v1/cadastro/entrar")).corpo.nome, "Sônia Prates");
  const e = await Empresa.findOne({ include: ["unidades", "gestores"] });
  assert.deepEqual([e.cnpj, Number(e.limiteCentavos), e.emailFatura, e.unidades[0].endereco, e.gestores.length], ["12ABC34501DE35", 200000, "sonia@exemplo.com", "Praça da Sé, 1, Sé, São Paulo, SP", 2]);
  assert.equal((await navegador().post("/v1/acesso/cnpj", { cnpj: CNPJ })).status, 409);
  const token = enviados.find((m) => m.para === "rui@exemplo.com").texto.match(/g=(\S+)/)[1]; const rui = navegador();
  assert.deepEqual((await rui.get(`/v1/convites/${token}`)).corpo, { situacao: "aberto", foto: "", empresa: "Mercado Modelo", papel: "gerente", unidade: "", nome: "Rui Tavares", email: "ru•••@exemplo.com" });
  assert.deepEqual((await rui.get("/v1/convites/inventado")).corpo, { situacao: "invalido" });
  const aceite = { nome: "Rui Tavares", senha: SENHA, aceite: VERSAO_LEGAL };
  const rs = await Promise.all([rui.post(`/v1/convites/${token}/aceitar`, aceite), navegador().post(`/v1/convites/${token}/aceitar`, aceite)]);
  assert.deepEqual(rs.map((x) => x.status).sort(), [201, 409]);
  assert.equal((await Conta.findOne({ where: { email: "rui@exemplo.com" } })).preferencias.guia, "dados", "o convidado também vê o guia");
  assert.deepEqual((await rui.get(`/v1/convites/${token}`)).corpo, { situacao: "usado" });
});
test("convite vence em sete dias", async () => {
  const { novoConvite } = await import("../../../src/features/convites/convites-criar.service.js"); const { Gestor } = await import("../../../src/models/index.js");
  const e = await Empresa.create({ nome: "X Y Z", razao: "X", cnpj: "11222333000181", email: "x@x.com", segmento: "loja", desde: "2026-01-01", procuracao: false, emailFatura: "x@x.com" });
  const { token, campos } = novoConvite(); await Gestor.create({ empresaId: e.id, nome: "Leo Dias", email: "leo@x.com", papel: "gerente", ...campos });
  adiantar(8 * DIA);
  assert.deepEqual((await navegador().get(`/v1/convites/${token}`)).corpo, { situacao: "vencido" });
  assert.equal((await navegador().post(`/v1/convites/${token}/aceitar`, { nome: "Leo Dias", senha: SENHA, aceite: VERSAO_LEGAL })).status, 410);
});
test("arquivo: tira a localização, recusa disfarce e ninguém vê o do outro", async () => {
  const { n } = await contaNova();
  assert.equal((await enviarArquivo(n, "frente", Buffer.from("<script>alert(1)</script>"))).status, 400);
  assert.equal((await enviarArquivo(n, "selfie", PDF)).corpo.message, "Aqui precisa ser uma foto.");
  assert.equal((await enviarArquivo(n, "frente", Buffer.alloc(11 * 1024 * 1024))).status, 413);
  const a = (await enviarArquivo(n, "frente")).corpo; const visto = await n.get(a.endereco);
  assert.equal(visto.cabecalhos.get("content-type"), "image/jpeg"); assert(!visto.corpo.includes("onde-eu-moro"));
  assert.equal((await n.put(a.endereco, await foto())).status, 409);
  const outra = (await contaNova({ email: "bia@exemplo.com", cpf: "111.444.777-35" })).n;
  assert.equal((await outra.get(a.endereco)).status, 404); assert.equal((await navegador().get(a.endereco)).status, 401);
  await enviarArquivo(n, "frente"); assert.equal(await Arquivo.count({ where: { papel: "frente", situacao: "pronto" } }), 1);
});
test("só a equipe entra na equipe", async () => {
  const { n } = await contaNova();
  assert.equal((await n.get("/v1/equipe/cadastros")).status, 401); assert.equal((await navegador().get("/v1/equipe/cadastros")).status, 401);
  await equipe();
  // 25/12/2026: o login passou a ser um só. Nem a senha certa conta a área, só o código. O resto está em seguranca/login-unico.test.js.
  adiantar(6e4); assert.deepEqual((await navegador().post("/v1/acesso/entrar", { email: "equipe@exemplo.com", senha: SENHA })).corpo, { duasEtapas: true });
});
test("repetir a mesma chave não decide duas vezes", async () => {
  await pessoaEnviada(); const eq = await equipe(); const { id } = await unico(eq, "analise");
  const h = { "idempotency-key": "k1" }, rota = `/v1/equipe/cadastros/${id}/decisao`;
  const a = await eq.post(rota, { decisao: "aprovar" }, h), b = await eq.post(rota, { decisao: "aprovar" }, h);
  assert.deepEqual([a.status, a.corpo], [b.status, b.corpo]); assert.equal(await Auditoria.count({ where: { acao: "cadastro.aprovar" } }), 1);
  assert.equal((await eq.post(rota, { decisao: "recusar", motivo: "Outro motivo aqui." }, h)).status, 409);
});
