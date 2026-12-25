/**
 * Pix pago à mão: a equipe faz a transferência pelo banco e diz aqui o que aconteceu. Nenhum dinheiro sai deste código.
 * Repetir a mesma resposta não muda nada nem avisa de novo.
 */
import { Auditoria, Repasse, sequelize } from "../../models/index.js";
import { conflito, naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { exigirConferencia } from "./chave-alerta.service.js";
import { comprovante, devolver, pagou, travarCarteira } from "./pix.service.js";

const comPix = async (id, fn) => {
  const alvo = await Repasse.findByPk(id, { attributes: ["contaId"] });
  if (!alvo) throw naoExiste("Não encontramos este Pix.");
  return sequelize.transaction(async (transaction) => {
    const autonomo = await travarCarteira(alvo.contaId, transaction);
    return fn(await Repasse.findByPk(id, { lock: true, transaction }), transaction, autonomo);
  });
};
const anotar = (equipe, acao, r, detalhe, ip, transaction) => Auditoria.create({ contaId: equipe.id, acao, alvo: r.id, detalhe: { idExterno: r.idExterno, centavos: r.centavos, chave: r.chaveMascarada, ...detalhe }, ip, em: agora() }, { transaction });
const tela = (r, repetido) => ({ id: r.id, situacao: r.situacao, motivo: r.motivo, pagoEm: r.pagoEm, repetido });

/** `conferido`: o horário da troca de chave que a equipe viu e conferiu. Só é pedido quando o Pix tem alerta. */
export async function marcarPixFeito(equipe, id, ip, conferido) {
  const feito = await comPix(id, async (r, transaction, autonomo) => {
    if (r.situacao === "falhou") throw conflito("pix-devolvido", "Este Pix já foi devolvido. Reenvie antes de marcar como feito.");
    if (r.situacao === "pago") return tela(r, true);
    const alerta = await exigirConferencia(r, autonomo, conferido, transaction);
    await anotar(equipe, "pix.feito", r, alerta ? { conferido: alerta } : {}, ip, transaction);
    await pagou(r, { id: r.idExterno }, transaction);
    return tela(r, false);
  });
  if (!feito.repetido) await comprovante(id);
  return feito;
}
/** O banco pode devolver minutos ou dias depois de a equipe marcar como feito: por isso vale também para o que já estava pago. */
export const marcarPixDevolvido = (equipe, id, motivo, ip) => comPix(id, async (r, transaction) => {
  if (r.situacao === "falhou") return tela(r, true);
  await anotar(equipe, "pix.devolvido", r, { de: r.situacao, motivo }, ip, transaction);
  await devolver(r, motivo, transaction);
  return tela(r, false);
});
