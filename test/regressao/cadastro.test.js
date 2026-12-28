/** Erros do cadastro e do convite que não podem voltar. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Cadastro, Conta, Empresa, Gestor } from "../../src/models/index.js";
import { concluirCadastro } from "../../src/features/cadastro/cadastro-concluir.service.js";
import { enviarConvite, novoConvite } from "../../src/features/convites/convites-criar.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { daqui } from "../../src/utils/relogio.js";
import { CPF, descer, limpar, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const DADOS = { nome: "Mercado Modelo", segmento: "mercado", telefone: "(11) 3000-0000", respNome: "Sônia Prates", respCpf: CPF, respCelular: "(11) 90000-0000", vinculo: "socio", unidade: "Centro", cep: "01001-000", rua: "Praça da Sé", numero: "1", bairro: "Sé", cidade: "São Paulo", uf: "SP", pagamento: "boleto", limite: "0" };
async function empresaAprovada(email, cnpj) {
  const conta = await Conta.create({ tipo: "gestor", email, senhaHash: "x", emailConfirmadoEm: new Date() });
  await Cadastro.create({ contaId: conta.id, tipo: "empresa", cnpj, status: "aprovado", dados: DADOS });
  await concluirCadastro(conta);
  return cnpj;
}
// 27/12/2026: quem era aprovado caía na tela sem saber o que faltava. A conta nasce com o guia ligado.
test("a conta da empresa aprovada nasce com o guia do primeiro acesso, sem perder as outras escolhas", async () => {
  await empresaAprovada("guia@exemplo.com", "11222333000181");
  assert.equal((await Conta.findOne({ where: { email: "guia@exemplo.com" } })).preferencias.guia, "dados");
});
const comoPaga = async (cnpj) => { const e = await Empresa.findOne({ where: { cnpj } }); return [e.modo, e.pagamento]; };

// 25/12/2026: a empresa aprovada nascia em fatura e boleto, com a fatura desligada, e não tinha como publicar pelo saldo.
test("empresa aprovada começa no saldo por Pix, e a troca da regra só vale para a próxima", async () => {
  const antes = await empresaAprovada("ana@exemplo.com", "11222333000181");
  assert.deepEqual(await comoPaga(antes), ["saldo", "pix"]);
  await trocarRegras({ FATURA_LIGADA: true });
  assert.deepEqual(await comoPaga(await empresaAprovada("bia@exemplo.com", "33000167000101")), ["fatura", "boleto"]);
  assert.deepEqual(await comoPaga(antes), ["saldo", "pix"], "quem já existia não muda");
});
// 25/12/2026: o e-mail dizia o prazo da configuração de hoje, e não o que ficou gravado no convite.
test("o e-mail do convite diz o prazo que está gravado no convite", async () => {
  const empresa = await Empresa.create({ nome: "Loja Exemplo", razao: "Loja", cnpj: "11222333000181", email: "loja@exemplo.com", segmento: "loja", desde: "2026-01-01", procuracao: false, emailFatura: "loja@exemplo.com" });
  const { token, campos } = novoConvite();
  const gestor = await Gestor.create({ empresaId: empresa.id, nome: "Ivo Reis", email: "ivo@exemplo.com", papel: "gerente", ...campos, conviteVenceEm: daqui({ dias: 3 }) });
  await enviarConvite({ gestor, token, empresa });
  assert.match(enviados.find((m) => m.para === "ivo@exemplo.com").texto, /\b3 dias/);
});
