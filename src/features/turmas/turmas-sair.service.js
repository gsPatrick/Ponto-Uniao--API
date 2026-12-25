/** A conta parou: os lugares das turmas que ainda não começaram ficam livres, sem olhar o prazo para cancelar. Reativar não devolve. */
import { Op } from "sequelize";
import { Auditoria, Turma, TurmaInscricao } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { quandoDaTurma } from "./turmas.service.js";

const TEXTO = {
  "conta-desativada": "A sua conta foi desativada, e o lugar ficou livre para outra pessoa. Se ela voltar, você pode se inscrever de novo, se houver lugar.",
  exclusao: "Você pediu para excluir a conta, e o lugar ficou livre para outra pessoa.",
};
/**
 * Dentro da transação que para a conta, com a linha do autônomo já travada: quem estiver entrando em uma turma espera, e depois não entra.
 * motivo: "conta-desativada" ou "exclusao". por: quem parou a conta. Turma que começou fica como está. Devolve os nomes das turmas.
 */
export async function sairDasTurmas(contaId, { motivo, por }, ip, transaction) {
  const quando = agora();
  const lista = await TurmaInscricao.findAll({
    where: { contaId, situacao: "inscrita" }, include: { model: Turma, as: "turma", required: true, where: { canceladaEm: null, inicioEm: { [Op.gt]: quando } } },
    order: [["turmaId", "ASC"]], lock: { level: transaction.LOCK.UPDATE, of: TurmaInscricao }, transaction,
  });
  for (const i of lista) {
    await i.update({ situacao: "cancelada", canceladaEm: quando, saida: motivo }, { transaction });
    await Auditoria.create({ contaId: por, acao: "turma.sair", alvo: contaId, detalhe: { turma: i.turmaId, motivo }, ip, em: quando }, { transaction });
    await avisar({ conta: contaId, tipo: "evento", titulo: `Você saiu da turma ${i.turma.nome}`, texto: `${quandoDaTurma(i.turma)}. ${TEXTO[motivo]}` }, transaction);
  }
  return lista.map((i) => i.turma.nome);
}
