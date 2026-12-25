/** Suspensão de reservas depois de uma falta. Quem cria e desfaz é a loja; aqui a pessoa vê e se justifica. */
import { Op } from "sequelize";
import { Missao, Participacao, Suspensao, sequelize } from "../../models/index.js";
import { kmEntre } from "../../utils/distancia.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { mudou } from "../avisos/avisar.service.js";
import { paraAutonomo } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";

const comFalta = { model: Participacao, as: "participacao", attributes: ["missaoId"] };
/** A que termina por último entre as que ainda valem. No dia `ate` a pessoa já pode reservar. */
export const suspensaoAtiva = (contaId, transaction) => Suspensao.findOne({
  where: { contaId, encerradaEm: null, ate: { [Op.gt]: diaEm(agora()) } }, include: comFalta, order: [["ate", "DESC"], ["criadoEm", "DESC"]], transaction,
});
/** O `pause` do front. `denied` é a última justificativa não aceita, com o motivo da equipe. */
export const verPausa = (s) => s && { mission: s.participacao?.missaoId ?? null, on: s.desde, until: s.ate, appeal: s.justificativa ?? null, ...(s.recusada && { denied: s.recusada }) };

/** A missão da falta vai junto: ela pode ser antiga e não estar na base. */
export async function verSuspensao({ conta, autonomo }) {
  const s = await suspensaoAtiva(conta.id);
  const m = s?.participacao && await Missao.findByPk(s.participacao.missaoId, { include: COM_GENTE });
  return { pause: verPausa(s), mission: m ? paraAutonomo(m, conta.id, { km: kmEntre(autonomo, m) }) : null };
}
async function mudar(contaId, campos) {
  await sequelize.transaction(async (transaction) => {
    const ativa = await suspensaoAtiva(contaId, transaction);
    if (!ativa) throw naoPermitido("sem-suspensao", "Suas reservas já estão liberadas.");
    const s = await Suspensao.findByPk(ativa.id, { lock: true, transaction });
    if (s.encerradaEm) throw naoPermitido("sem-suspensao", "Suas reservas já estão liberadas.");
    await s.update(campos, { transaction });
    await mudou({ conta: contaId }, transaction);
  });
}
export async function justificar(quem, { reason, text }) {
  await mudar(quem.conta.id, { justificativa: { reason, text, on: diaEm(quem.feito.em) }, recusada: null });
  return verSuspensao(quem);
}
export async function retirarJustificativa(quem) {
  await mudar(quem.conta.id, { justificativa: null });
  return verSuspensao(quem);
}
