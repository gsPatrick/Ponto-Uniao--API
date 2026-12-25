/** A chave Pix é o alvo preferido de quem rouba conta: pede senha, avisa por e-mail e fica na auditoria. */
import { Auditoria, sequelize } from "../../models/index.js";
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { cifrarTexto, decifrarTexto } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";
import { ehChave, esconderChave, limparChave, tipoDaChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { chaveDe, travarCarteira } from "../pagamentos/pix.service.js";
import { tentarEmail } from "../emails/emails.service.js";

const ERRO = {
  cpf: "Digite o CPF completo.", celular: "Digite o DDD e o número.",
  email: "Falta algo no e-mail. Exemplo: nome@email.com", aleatoria: "A chave tem 32 letras e números, com traços.",
};
export const verChave = (autonomo) => ({ tipo: autonomo.pixTipo, pix: esconderChave(chaveDe(autonomo)) });

export async function trocarChave(conta, { tipo: pedido, chave: bruta, senha }, ip) {
  await exigirSenha(conta, senha);
  const cpf = decifrarTexto(conta.cpfCifrado);
  const tipo = pedido ?? tipoDaChave(bruta, cpf);
  if (!ehChave(tipo, bruta.trim())) throw invalido("chave-invalida", ERRO[tipo], { campo: "chave" });
  const chave = limparChave(tipo, bruta);
  if (tipo === "cpf" && chave !== cpf) throw naoPermitido("chave-de-outro", "A chave precisa estar no seu CPF.", { campo: "chave" });
  const mudou = await sequelize.transaction(async (transaction) => {
    const autonomo = await travarCarteira(conta.id, transaction);
    if (autonomo.pixTipo === tipo && limparChave(tipo, chaveDe(autonomo)) === chave) return false;
    const de = esconderChave(chaveDe(autonomo));
    await autonomo.update({ pixTipo: tipo, pixCifrado: cifrarTexto(chave) }, { transaction });
    await Auditoria.create({ contaId: conta.id, acao: "pix.trocar", alvo: conta.id, detalhe: { de, para: esconderChave(chave), tipo }, ip, em: agora() }, { transaction });
    await avisar({ conta: conta.id, tipo: "evento", titulo: "Sua chave Pix mudou", texto: "Ela vale a partir do próximo Pix. Se não foi você, fale com o suporte agora." }, transaction);
    return true;
  });
  if (mudou) await tentarEmail(conta.email, "chave-pix-mudou", { chave: esconderChave(chave) });
  return { tipo, pix: esconderChave(chave) };
}
