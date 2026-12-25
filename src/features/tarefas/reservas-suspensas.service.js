/** Quem faltou perde as reservas que ainda não começaram. Fica fora da ação da loja: cada missão tem a própria trava. */
import { Op, QueryTypes } from "sequelize";
import { Suspensao, sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { agora } from "../../utils/relogio.js";
import { travarFaltas } from "../empresa-missoes/suspensao-da-falta.service.js";
import { tirarDaMissao } from "../missoes/tirar-da-missao.service.js";
import { CAIU, comMissao } from "../participacao/participacao.service.js";

const avisos = (p) => ({
  pessoa: ["Sua reserva caiu", "Com a falta, as suas reservas são desfeitas. Esta não conta como outra falta."],
  loja: [`A reserva de ${p.autonomo?.nome ?? "uma pessoa"} caiu`, "O lugar voltou para a lista de missões."],
});
const derrubar = (id) => comMissao(id, async (m, transaction) => {
  if (m.canceladaEm || m.inicioEm <= agora()) return;
  const reservas = m.participacoes.filter((p) => ["reservada", "confirmada"].includes(p.situacao));
  // Sempre na mesma ordem, para duas tarefas não esperarem uma pela outra.
  for (const conta of reservas.map((p) => p.contaId).sort()) await travarFaltas(conta, transaction);
  // Entre a busca e a trava, a loja pode ter desfeito a falta.
  const suspensas = new Set((await Suspensao.findAll({ where: { contaId: reservas.map((p) => p.contaId), motivo: "falta", encerradaEm: null, fimEm: { [Op.gt]: agora() } }, attributes: ["contaId"], transaction })).map((s) => s.contaId));
  await tirarDaMissao(m, reservas.filter((p) => suspensas.has(p.contaId)), { origem: CAIU, acao: "suspensao", avisos }, transaction);
});
export async function derrubarReservas() {
  const missoes = await sequelize.query(`SELECT DISTINCT m.id FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN suspensoes s ON s.conta_id = p.conta_id
    WHERE p.situacao IN ('reservada','confirmada') AND m.cancelada_em IS NULL AND m.inicio_em > :agora AND s.motivo = 'falta' AND s.encerrada_em IS NULL AND s.fim_em > :agora`, { replacements: { agora: agora() }, type: QueryTypes.SELECT });
  return cadaUm(missoes, ({ id }) => derrubar(id));
}
