import { Op } from "sequelize";
import { Cadastro, Conta, Empresa } from "../../models/index.js";
import { consultarCnpj } from "../../providers/brasilapi/index.js";
import { conflito, foraDoAr, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { indice } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";

export const cpfOcupado = () => conflito("cpf-ocupado", "Este CPF já tem conta.", { campo: "cpf" });
export const cnpjOcupado = () => conflito("cnpj-ocupado", "Este CNPJ já tem conta.", { campo: "cnpj" });

/** Quem saiu suspenso não volta com um cadastro novo. Sem data nem motivo: quem digita o número pode não ser a pessoa. */
const suspensa = (campo) => conflito("conta-suspensa", `A conta deste ${campo.toUpperCase()} está suspensa. Para resolver, fale com o suporte.`, { campo });
export async function cpfLivre(cpf) {
  const conta = await Conta.findOne({ where: { tipo: "autonomo", cpfIndice: indice(cpf), emailConfirmadoEm: { [Op.ne]: null }, excluidaEm: null }, attributes: ["exclusaoPedidaEm"] });
  if (conta) throw conta.exclusaoPedidaEm ? suspensa("cpf") : cpfOcupado();
}
export async function cnpjLivre(cnpj) {
  const [empresa, cadastros] = await Promise.all([Empresa.findOne({ where: { cnpj, situacao: { [Op.ne]: "encerrada" } }, attributes: ["situacao", "encerramentoPedidoEm"] }), Cadastro.count({ where: { cnpj, status: { [Op.ne]: "email" } } })]);
  // Bloqueada ou desativada ainda entra, para pagar ou pedir revisão. Só quem parou e pediu para sair fica de fora.
  if (empresa?.encerramentoPedidoEm && empresa.situacao !== "ativa") throw suspensa("cnpj");
  if (empresa || cadastros) throw cnpjOcupado();
}
/** Dados da Receita, ou erro com o texto que a tela mostra. */
export async function empresaNaReceita(cnpj, { aceitaInativa = false } = {}) {
  let dados;
  try { dados = await consultarCnpj(cnpj); } catch (e) { log.warn({ motivo: e.message }, "consulta de CNPJ falhou"); throw foraDoAr(); }
  if (!dados) throw naoExiste("A Receita não tem este CNPJ. Confira os números.");
  if (!dados.ativa && !aceitaInativa) throw naoPermitido("empresa-inativa", `Na Receita, esta empresa está ${dados.situacao || "inativa"}.`, { campo: "cnpj" });
  return dados;
}
