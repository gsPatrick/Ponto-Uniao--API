import { DOCUMENTOS_LEGAIS } from "../../config/regras.js";
import { Aceite, Cadastro, Conta, sequelize } from "../../models/index.js";
import { AppError, conflito } from "../../utils/app-error.js";
import { cifrarTexto, guardarSenha, indice, segredo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { cnpjLivre, cnpjOcupado, cpfLivre, cpfOcupado, empresaNaReceita } from "./consulta.service.js";
import { enviarCodigo } from "./codigo.service.js";

/** Cria a conta ainda sem confirmar. Quem não confirmou o e-mail não segura e-mail, CPF nem CNPJ. */
export async function registrar({ tipo, nome, email, senha, cpf, cnpj, aceite }, { ip }) {
  const tipoConta = tipo === "empresa" ? "gestor" : "autonomo";
  let receita = null;
  if (cpf) await cpfLivre(cpf);
  else {
    await cnpjLivre(cnpj);
    // Consulta fora do ar não impede o cadastro: a equipe confere depois.
    receita = await empresaNaReceita(cnpj).catch((e) => { if (e instanceof AppError && e.statusCode === 502) return null; throw e; });
  }
  const senhaHash = await guardarSenha(senha);
  const conta = await sequelize.transaction(async (transaction) => {
    const antes = await Conta.findOne({ where: { tipo: tipoConta, email, excluidaEm: null }, lock: true, transaction });
    if (antes?.emailConfirmadoEm) throw conflito("email-ocupado", "Este e-mail já tem conta. Entre ou recupere a senha.", { campo: "email" });
    await antes?.destroy({ transaction });
    const nova = await Conta.create({ tipo: tipoConta, email, senhaHash, ...(cpf && { cpfCifrado: cifrarTexto(cpf), cpfIndice: indice(cpf) }) }, { transaction });
    await Aceite.create({ contaId: nova.id, versao: aceite, documentos: DOCUMENTOS_LEGAIS[tipoConta], ip }, { transaction });
    const dados = receita ? cortar({ razao: receita.razao, atividade: receita.atividade, nome: receita.fantasia, ...enderecoDe(receita.endereco) }) : {};
    if (nome) dados.nome = nome; // o que a pessoa escreveu vale mais que a Receita
    if (tipo === "empresa") dados.razao ||= nome || "";
    await Cadastro.create({ contaId: nova.id, tipo, cnpj: cnpj || null, dados }, { transaction });
    return nova;
  });
  const pedido = segredo();
  return { ...(await enviarCodigo(conta, "cadastro", { pedido })), pedido };
}
/** O texto da Receita pode passar do que a tela aceita: sem o corte, a pessoa não conseguiria salvar a etapa. */
const MAXIMO = { razao: 160, atividade: 200, nome: 40, rua: 120, numero: 12, complemento: 60, bairro: 80, cidade: 80 };
const cortar = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, MAXIMO[k] ? v.slice(0, MAXIMO[k]).trim() : v]));
const enderecoDe = ({ cep, ...e }) => {
  const c = cep.replace(/^(\d{5})(\d{3})$/, "$1-$2");
  return { ...e, cep: c, cepVisto: c, cepLido: !!c };
};

/** E-mail confirmado: agora sim o CPF ou CNPJ fica preso a esta conta. */
export async function confirmarCadastro(conta) {
  try {
    await sequelize.transaction(async (transaction) => {
      await conta.update({ emailConfirmadoEm: agora() }, { transaction });
      await Cadastro.update({ status: "dados" }, { where: { contaId: conta.id, status: "email" }, transaction });
    });
  } catch (e) {
    // Outra pessoa confirmou o mesmo número entre o cadastro e o código.
    if (e.name === "SequelizeUniqueConstraintError") throw conta.tipo === "autonomo" ? cpfOcupado() : cnpjOcupado();
    throw e;
  }
}
