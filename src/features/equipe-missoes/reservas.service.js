/** O que uma pessoa ainda tem marcado, para a equipe decidir o que cancelar. */
import { Op } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Conta, Empresa, Missao, Participacao, Unidade } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { reservasFuturas } from "../missoes/cancelar-reservas.service.js";
import { horario } from "../participacao/missao-textos.service.js";

/** `agora`: missões que já começaram. Não dá para cancelar por aqui, então vai o contato da loja. `futuras`: as que dá, da mais próxima à mais distante. */
export async function reservasDaPessoa(contaId) {
  if (!(await Conta.count({ where: { id: contaId, tipo: "autonomo" } }))) throw naoExiste("Não encontramos esta pessoa.");
  const dentro = await Participacao.findAll({
    where: { contaId, [Op.or]: [{ situacao: "presente" }, { situacao: ["reservada", "confirmada"], "$missao.fim_em$": { [Op.gt]: agora() } }] },
    include: { model: Missao, as: "missao", required: true, where: { canceladaEm: null, inicioEm: { [Op.lte]: agora() } }, include: [{ model: Empresa, as: "empresa" }, { model: Unidade, as: "unidade" }] },
    order: [[{ model: Missao, as: "missao" }, "inicioEm", "ASC"], ["id", "ASC"]],
  });
  return {
    agora: dentro.map(({ id, situacao, missao: m }) => ({ id, status: situacao, mission: m.id, role: m.funcao, date: m.dia, time: horario(m), name: funcao(m.funcao)?.nome ?? m.funcao, start: m.inicioMin / 60, hours: m.duracaoMin / 60, place: m.empresa.nome, unit: m.unidade.nome, contact: { phone: m.empresa.telefone ?? "", email: m.empresa.email ?? "" } })),
    futuras: await reservasFuturas(contaId),
  };
}
