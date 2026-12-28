/** Aprovado: o que a pessoa preencheu vira a conta dela. Mesma passagem que o front fazia em `finish`. */
import { randomUUID } from "node:crypto";
import { Autonomo, Cadastro, Empresa, Gestor, Unidade, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { cifrarTexto, decifrarTexto } from "../../utils/cripto.js";
import { digitos } from "../../utils/documentos.js";
import { fusoDoEstado } from "../../utils/fuso.js";
import { agora } from "../../utils/relogio.js";
import { arquivosDe } from "../arquivos/arquivos.service.js";
import { linhaDe, partesDe } from "../../utils/endereco.js";
import { posicionar } from "../consultas/posicao.service.js";
import { enviarConvite, novoConvite } from "../convites/convites-criar.service.js";
import { guardarDoCadastro } from "../documentos/exigencia.service.js";
import { regrasAgora } from "../regras/regras.service.js";

const diaDe = (data) => data.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

async function criarAutonomo(conta, d, transaction) {
  const pix = { cpf: decifrarTexto(conta.cpfCifrado), celular: d.pixCelular ?? d.celular, email: d.pixEmail ?? conta.email, aleatoria: d.pixChave };
  const pixTipo = d.pixTipo || "cpf";
  await Autonomo.create({
    contaId: conta.id, nome: d.nome, apelido: d.nome, transporte: d.transporte || "", experiencias: d.experiencias || [], bio: "",
    cep: digitos(d.cep || ""), endereco: linhaDe(d), enderecoPartes: partesDe(d), contatoNome: d.contatoNome || "", contatoTelefone: d.contatoTelefone || "", pixTipo, pixCifrado: cifrarTexto(pix[pixTipo]),
  }, { transaction });
  await conta.update({ celular: digitos(d.celular), preferencias: { ...conta.preferencias, guia: "dados", funcoes: d.funcoes || [], distancia: d.distancia || "5", dias: d.dias || [] } }, { transaction });
  return [];
}
async function criarEmpresa(conta, d, cnpj, transaction) {
  const { valores } = await regrasAgora(transaction);
  const empresa = await Empresa.create({
    nome: d.nome, razao: d.razao || d.nome, cnpj, telefone: d.telefone, email: conta.email, segmento: d.segmento, sobre: "",
    desde: diaDe(agora()), procuracao: d.vinculo === "procurador", emailFatura: d.emailFatura || conta.email, modo: valores.FATURA_LIGADA ? "fatura" : "saldo", pagamento: valores.FATURA_LIGADA ? d.pagamento || "boleto" : "pix",
    pedido: d.pedido || "", limiteCentavos: Number(d.limite || 0) * 100,
  }, { transaction });
  await Unidade.create({ empresaId: empresa.id, nome: d.unidade, cep: digitos(d.cep || ""), endereco: linhaDe(d), chegada: d.chegada || "", fuso: fusoDoEstado(d.uf) }, { transaction });
  await Gestor.create({ empresaId: empresa.id, contaId: conta.id, nome: d.respNome, email: conta.email, papel: "dono", vinculo: d.vinculo === "procurador" ? "procurador" : "socio", aceitoEm: agora() }, { transaction });
  await conta.update({ celular: digitos(d.respCelular), cpfCifrado: cifrarTexto(digitos(d.respCpf)), preferencias: { ...conta.preferencias, guia: "dados" } }, { transaction });
  const convites = [];
  for (const g of d.gestores || []) {
    const id = randomUUID(), { token, campos } = novoConvite(id, 0, valores);
    const gestor = await Gestor.create({ id, empresaId: empresa.id, nome: g.nome, email: g.email, papel: g.papel, ...campos }, { transaction });
    convites.push({ gestor, token, empresa });
  }
  return convites;
}
export async function concluirCadastro(conta) {
  let cep;
  const convites = await sequelize.transaction(async (transaction) => {
    const c = await Cadastro.findByPk(conta.id, { lock: true, transaction });
    if (c?.status === "concluido") return []; // tocou duas vezes em "Entrar"
    if (c?.status !== "aprovado") throw naoPermitido("cadastro-pendente", "Seu cadastro ainda não foi aprovado.");
    cep = digitos(c.dados.cep || "");
    const feitos = c.tipo === "autonomo" ? await criarAutonomo(conta, c.dados, transaction) : await criarEmpresa(conta, c.dados, c.cnpj, transaction);
    await guardarDoCadastro(c, await arquivosDe(conta.id, transaction), transaction);
    await c.update({ status: "concluido", dados: {} }, { transaction }); // o rascunho não fica guardado em dobro
    return feitos;
  });
  await Promise.all([posicionar(cep), ...convites.map(enviarConvite)]);
}
