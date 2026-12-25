/** Trocar a chave Pix de uma conta desativada, a pedido pelo suporte. Na conta ativa, só a própria pessoa troca. */
import { Autonomo, Conta, Pedido } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { conferirChave, gravarChave } from "../ganhos/chave-pix.service.js";

const AVISO = "A equipe trocou a pedido seu, pelo suporte. O Pix que ainda não saiu também vai para a chave nova. Se não foi você, fale com o suporte agora.";
/** `identidade`: como a equipe conferiu que é a pessoa. Fica na auditoria, com quem trocou e a chave de antes e a nova, escondidas. */
export async function trocarChaveDaPessoa(equipe, contaId, { tipo, chave, senha, identidade, pedido }, ip) {
  await exigirSenha(equipe, senha);
  const conta = await Conta.findOne({ where: { id: contaId, tipo: "autonomo", excluidaEm: null } });
  if (!conta || !(await Autonomo.count({ where: { contaId } }))) throw naoExiste("Não encontramos esta pessoa.");
  if (conta.situacao !== "desativada") throw naoPermitido("conta-ativa", "Esta conta está ativa. A própria pessoa troca a chave.");
  if (pedido && !(await Pedido.count({ where: { id: pedido, contaId } }))) throw naoExiste("Não encontramos este pedido.");
  const nova = conferirChave(conta, { tipo, chave });
  const { mudou, de, para } = await gravarChave(conta, nova, { por: equipe.id, acao: "pix.trocar.equipe", detalhe: { identidade, ...(pedido && { pedido }) }, texto: AVISO }, ip);
  return { tipo: nova.tipo, mudou, de, para };
}
