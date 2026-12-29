/** Suspensão de reservas, por falta ou por não confirmar a presença. Aqui a pessoa vê e justifica a falta. */
import { Op } from "sequelize";
import { Missao, Participacao, Suspensao, sequelize } from "../../models/index.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { kmEntre } from "../../utils/distancia.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { paraAutonomo } from "../participacao/missao-formato.service.js";
import { regrasDaReserva } from "../participacao/regras-da-reserva.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";

/** Com a função da missão: ela pode ter regras próprias. */
export const comFalta = { model: Participacao, as: "participacao", attributes: ["missaoId"], include: { model: Missao, as: "missao", attributes: ["funcao"] } };
/** A que termina por último entre as que ainda valem. Em `fimEm`, no minuto certo, a pessoa já pode reservar. */
export const suspensaoAtiva = (contaId, transaction, { motivo } = {}) => Suspensao.findOne({
  where: { contaId, encerradaEm: null, fimEm: { [Op.gt]: agora() }, ...(motivo && { motivo }) }, include: comFalta, order: [["fimEm", "DESC"], ["criadoEm", "DESC"]], transaction,
});
/** Vale a regra do dia da reserva que virou falta. */
export const travaAntecipar = (s) => s?.motivo === "falta" && regrasDe(s.regraVersao).SUSPENSAO_SEM_ANTECIPAR;
/** O `pause` do front. `noAdvance`: também não antecipa. `endsAt` é o fim exato; `hours`, quanto ela dura ao todo; `kind`, o motivo: "falta" ou "sem-confirmar"; `rules`, as regras da reserva que a causou. `denied` é a última justificativa não aceita, com o motivo da equipe. */
export const verPausa = (s) => s && { mission: s.participacao?.missaoId ?? null, on: s.desde, until: s.ate, endsAt: s.fimEm.toISOString(), hours: Math.round((s.fimEm - s.inicioEm) / 36e5), kind: s.motivo, ...(travaAntecipar(s) && { noAdvance: true }), rules: regrasDaReserva(s.participacao ? regrasDe(s.regraVersao, s.participacao.missao.funcao) : regrasDe(s.regraVersao)), appeal: s.justificativa ?? null, ...(s.recusada && { denied: s.recusada }) };

/** A missão da falta vai junto: ela pode ser antiga e não estar na base. */
export async function verSuspensao({ conta, autonomo }) {
  const s = await suspensaoAtiva(conta.id);
  const m = s?.participacao && await Missao.findByPk(s.participacao.missaoId, { include: COM_GENTE });
  return { pause: verPausa(s), mission: m ? paraAutonomo(m, conta.id, { km: kmEntre(autonomo, m) }) : null };
}
async function mudar(contaId, campos) {
  await sequelize.transaction(async (transaction) => {
    const ativa = await suspensaoAtiva(contaId, transaction, { motivo: "falta" });
    if (!ativa && await suspensaoAtiva(contaId, transaction)) throw naoPermitido("so-falta", "Só dá para justificar uma falta. Esta suspensão termina sozinha.");
    if (!ativa) throw naoPermitido("sem-suspensao", "Suas reservas já estão liberadas.");
    const s = await Suspensao.findByPk(ativa.id, { lock: true, transaction });
    if (s.encerradaEm) throw naoPermitido("sem-suspensao", "Suas reservas já estão liberadas.");
    // Reescrever a justificativa não recomeça a espera.
    await s.update({ ...campos, justificadaEm: campos.justificativa ? (s.justificativa && s.justificadaEm) || agora() : null }, { transaction });
    await mudou({ conta: contaId }, transaction);
  });
}
/** `nome`: o motivo como estava escrito no dia. */
export async function justificar(quem, { reason, text }) {
  const motivo = await escolher("motivos", "falta", reason, { campo: "reason", erro: "Escolha um motivo.", feito: quem.feito });
  await conferirLimite("justificativa", text, "text", undefined, quem.feito);
  await mudar(quem.conta.id, { justificativa: { reason: motivo.id, nome: motivo.nome, text, on: diaEm(quem.feito.em) }, recusada: null });
  return verSuspensao(quem);
}
export async function retirarJustificativa(quem) {
  await mudar(quem.conta.id, { justificativa: null });
  return verSuspensao(quem);
}
