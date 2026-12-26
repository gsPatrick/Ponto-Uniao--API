/** Trocar a chave Pix de uma conta desativada, a pedido pelo suporte. Na conta ativa, só a própria pessoa troca. */
import { Autonomo, Conta, Pedido } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { conferirChave, gravarChave } from "../ganhos/chave-pix.service.js";

/** `identidade`: como a equipe conferiu que é a pessoa. Fica na auditoria, com quem trocou e a chave de antes e a nova, escondidas. */
export async function trocarChaveDaPessoa(equipe, contaId, { tipo, chave, senha, identidade, pedido }, ip) {
  await exigirSenha(equipe, senha);
  const conta = await Conta.findOne({ where: { id: contaId, tipo: "autonomo", excluidaEm: null } });
  if (!conta || !(await Autonomo.count({ where: { contaId } }))) throw naoExiste("Não encontramos esta pessoa.");
  if (conta.situacao !== "desativada") throw naoPermitido("conta-ativa", "Esta conta está ativa. A própria pessoa troca a chave.");
  if (pedido && !(await Pedido.count({ where: { id: pedido, contaId } }))) throw naoExiste("Não encontramos este pedido.");
  // Pelo CPF não precisa escrever: vale o do cadastro.
  const nova = conferirChave(conta, { tipo, chave: chave ?? decifrarTexto(conta.cpfCifrado) });
  const { mudou, de, para } = await gravarChave(conta, nova, { por: equipe.id, acao: "pix.trocar.equipe", detalhe: { identidade, ...(pedido && { pedido }) }, aviso: "chave-pix-equipe" }, ip);
  return { tipo: nova.tipo, mudou, de, para };
}
