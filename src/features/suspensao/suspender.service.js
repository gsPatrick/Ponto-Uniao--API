/** Cria a suspensão, contada em horas a partir de `inicioEm`, e avisa a pessoa com o dia e a hora em que ela volta. */
import { Suspensao } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { avisarSuspensao } from "../avisos/avisos-prontos.service.js";

/** motivo: "falta" ou "sem-confirmar". */
export async function suspenderPor(missao, p, { motivo, horas, inicioEm = agora() }, transaction) {
  const fimEm = new Date(inicioEm.getTime() + horas * 36e5);
  const s = await Suspensao.create({ contaId: p.contaId, participacaoId: p.id, motivo, regraVersao: p.regraVersao, inicioEm, fimEm, desde: diaEm(inicioEm), ate: diaEm(fimEm) }, { transaction });
  await avisarSuspensao({ conta: p.contaId, por: motivo, ate: fimEm, missao, chave: s.id }, transaction);
  return s;
}
