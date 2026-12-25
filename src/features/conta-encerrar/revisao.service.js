/** Conta desativada: a pessoa vê o motivo e pede que alguém da equipe reveja. */
import { conferirLimite } from "../conteudo/listas.service.js";
import { Op } from "sequelize";
import { Conta, Empresa, Pedido, sequelize } from "../../models/index.js";
import { conflito, naoPermitido } from "../../utils/app-error.js";
import { abrirPedido, CONVERSA, reler, verPedido } from "../suporte/pedidos.service.js";
import { contasDe, exigirResponsavel } from "../suporte/quem.service.js";

export const REVISAO = { grupo: "conta", tipo: "revisao", assunto: "Revisão da conta" };
/** Na empresa, a situação é a dela; a conta de um gestor também pode parar sozinha. */
export const situacaoDa = ({ conta, empresa }) => { const x = conta.situacao === "desativada" || !empresa ? conta : empresa; return { conta: x.situacao, contaMotivo: x.motivo }; };
/** Na transação só interessa se existe: a conversa traz duas buscas juntas, e a conexão faz uma por vez. */
const aberta = async (q, transaction) => Pedido.findOne({ where: { contaId: await contasDe(q, null, transaction), grupo: "conta", tipo: "revisao", situacao: { [Op.ne]: "encerrado" }, apagadoEm: null }, ...(!transaction && { include: CONVERSA }), order: [["criadoEm", "DESC"]], transaction });

export async function verSituacao(q) {
  const p = await aberta(q);
  return { ...situacaoDa(q), revisao: p && verPedido(p) };
}
export async function pedirRevisao(q, texto) {
  await conferirLimite("mensagemDoSuporte", texto, "texto");
  exigirResponsavel(q, "Só o Responsável pela conta pode pedir a revisão.");
  const p = await sequelize.transaction(async (transaction) => {
    // Uma revisão por vez: trava a empresa ou a conta antes de olhar.
    const dono = q.empresa ? await Empresa.findByPk(q.empresa.id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction }) : null;
    const conta = await Conta.findByPk(q.conta.id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    if (situacaoDa({ conta, empresa: dono }).conta !== "desativada") throw naoPermitido("conta-ativa", "A sua conta não está desativada.");
    if (await aberta(q, transaction)) throw conflito("ja-pedida", "Você já pediu a revisão. Acompanhe pela conversa.");
    return abrirPedido(q, { ...REVISAO, texto }, transaction);
  });
  return reler(p.id);
}
