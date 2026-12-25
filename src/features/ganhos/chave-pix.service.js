/** A chave Pix é o alvo preferido de quem rouba conta: pede senha, avisa por e-mail e fica na auditoria. */
import { Auditoria, Repasse, sequelize } from "../../models/index.js";
import { esperaEquipe } from "../../providers/pagamentos/index.js";
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { cifrarTexto, decifrarTexto } from "../../utils/cripto.js";
import { ehChave, esconderChave, limparChave, tipoDaChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { CHAVE_PIX } from "../avisos/avisos.constants.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { chaveDe, travarCarteira } from "../pagamentos/pix.service.js";
import { tentarEmail } from "../emails/emails.service.js";

const ERRO = {
  cpf: "Digite o CPF completo.", celular: "Digite o DDD e o número.",
  email: "Falta algo no e-mail. Exemplo: nome@email.com", aleatoria: "A chave tem 32 letras e números, com traços.",
};
export const verChave = (autonomo) => ({ tipo: autonomo.pixTipo, pix: esconderChave(chaveDe(autonomo)) });

/** Diz se a chave serve para esta pessoa, com o texto que a tela mostra. */
export function conferirChave(conta, { tipo: pedido, chave: bruta }) {
  const cpf = decifrarTexto(conta.cpfCifrado);
  const tipo = pedido ?? tipoDaChave(bruta, cpf);
  if (!ehChave(tipo, bruta.trim())) throw invalido("chave-invalida", ERRO[tipo], { campo: "chave" });
  const chave = limparChave(tipo, bruta);
  if (tipo === "cpf" && chave !== cpf) throw naoPermitido("chave-de-outro", "A chave precisa estar no seu CPF.", { campo: "chave" });
  return { tipo, chave };
}
const DA_PESSOA = { acao: "pix.trocar", texto: "O Pix que ainda não saiu também vai para ela. Se não foi você, fale com o suporte agora." };
/**
 * Grava a chave já conferida, com auditoria, aviso no aplicativo e e-mail. `por`: quem trocou, se não foi a própria pessoa.
 * O suporte usa para a conta desativada, depois de validar a identidade; a pessoa, nesse caso, não troca sozinha.
 */
export async function gravarChave(conta, { tipo, chave }, { por = conta.id, acao = DA_PESSOA.acao, detalhe = {}, texto = DA_PESSOA.texto } = {}, ip) {
  const para = esconderChave(chave);
  const de = await sequelize.transaction(async (transaction) => {
    const autonomo = await travarCarteira(conta.id, transaction);
    if (autonomo.pixTipo === tipo && limparChave(tipo, chaveDe(autonomo)) === chave) return null;
    const antes = esconderChave(chaveDe(autonomo));
    const em = agora();
    // Cadastrar a primeira chave não é troca: não havia para onde o dinheiro ir.
    await autonomo.update({ pixTipo: tipo, pixCifrado: cifrarTexto(chave), ...(antes && { pixTrocadoEm: em, pixTrocadoPor: por === conta.id ? "pessoa" : "equipe", pixAnterior: antes }) }, { transaction });
    // Pago à mão, o Pix que ainda espera vai para a chave nova: a antiga já não está guardada.
    if (esperaEquipe()) await Repasse.update({ chaveMascarada: para }, { where: { contaId: conta.id, situacao: "enviando" }, transaction });
    const { id } = await Auditoria.create({ contaId: por, acao, alvo: conta.id, detalhe: { ...detalhe, de: antes, para, tipo }, ip, em }, { transaction });
    await avisar({ conta: conta.id, tipo: "evento", titulo: "Sua chave Pix mudou", texto, chave: `${CHAVE_PIX}${id}` }, transaction);
    return antes;
  });
  if (de !== null) await tentarEmail(conta.email, "chave-pix-mudou", { chave: para });
  return { mudou: de !== null, de: de ?? para, para };
}
export async function trocarChave(conta, dados, ip) {
  await exigirSenha(conta, dados.senha);
  const nova = conferirChave(conta, dados);
  const { para } = await gravarChave(conta, nova, {}, ip);
  return { tipo: nova.tipo, pix: para };
}
