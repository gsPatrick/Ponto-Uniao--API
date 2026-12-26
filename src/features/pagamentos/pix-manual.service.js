/**
 * Pix pago à mão: a equipe faz a transferência pelo banco e diz aqui o que aconteceu. Nenhum dinheiro sai deste código.
 * Repetir a mesma resposta não muda nada nem avisa de novo.
 */
import { Auditoria, Repasse, sequelize } from "../../models/index.js";
import { conflito, naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { reais } from "../../utils/horas.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { registrarDevolucao, totalDaEquipe } from "./devolucao.service.js";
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
const tela = (r, repetido) => ({ id: r.id, situacao: r.situacao, motivo: r.motivo, pagoEm: r.pagoEm, valor: reais(r.centavos), voltou: reais(r.devolvidoCentavos), repetido });

/** O Pix do gateway, só o gateway conclui. A não ser que o dono tenha assumido, com a certeza de que ele não está lá. */
function exigirMaos(r) { if (r.modo === "automatico" && r.esperaMotivo !== "equipe") throw conflito("pix-do-gateway", "Este Pix sai sozinho pela Efí. Para fazer no seu banco, o dono precisa tocar em Pagar à mão antes."); }
/** `conferido`: o horário da troca de chave que a equipe viu e conferiu. Só é pedido quando o Pix tem alerta. */
export async function marcarPixFeito(equipe, id, ip, conferido) {
  const feito = await comPix(id, async (r, transaction, autonomo) => {
    if (r.situacao === "falhou") throw conflito("pix-devolvido", "O banco devolveu este Pix. Toque em Mandar de novo antes de marcar como feito.");
    if (r.situacao === "pago") return tela(r, true);
    exigirMaos(r);
    const alerta = await exigirConferencia(r, autonomo, conferido, transaction);
    await anotar(equipe, "pix.feito", r, alerta ? { conferido: alerta } : {}, ip, transaction);
    await pagou(r, { id: r.idExterno }, transaction);
    return tela(r, false);
  });
  if (!feito.repetido) await comprovante(id);
  return feito;
}
/**
 * O banco pode devolver minutos ou dias depois do pagamento, inteiro ou em parte. Vale para o Pix da equipe e para o que a Efí já pagou.
 * `valor`: o total deste Pix que voltou até agora. Sem ele, voltou tudo. Zero: a equipe conferiu, e nada voltou.
 */
export async function marcarPixDevolvido(equipe, id, motivo, ip, valor) {
  const antes = await Repasse.findByPk(id);
  // Só para ficar escrito o que a Efí dizia na hora. Ela não responder não impede o registro.
  const naEfi = antes?.modo === "automatico" && antes.situacao === "pago" && antes.tentadoEm ? await provedorDe(antes).consultarPix(antes.idExterno).then((p) => ({ situacao: p.situacao, voltou: p.devolvido ?? null }), () => ({ situacao: "sem-resposta" })) : null;
  return comPix(id, async (r, transaction) => {
    if (r.situacao === "falhou") return tela(r, true);
    if (r.situacao === "enviando") {
      exigirMaos(r);
      if (valor !== undefined && Math.round(valor * 100) !== r.centavos) throw conflito("ainda-nao-pago", "Este Pix ainda não foi marcado como feito. Só dá para registrar a volta de uma parte depois disso.");
      await anotar(equipe, "pix.devolvido", r, { de: r.situacao, motivo }, ip, transaction);
      await devolver(r, motivo, transaction);
      return tela(r, false);
    }
    const total = totalDaEquipe(r, valor), ja = r.devolvidoCentavos;
    if (total <= ja && !r.devolucaoAConferirEm) return tela(r, true);
    await anotar(equipe, "pix.devolvido", r, { de: r.situacao, motivo, voltou: Math.max(0, total - ja), total: Math.max(total, ja), ...(naEfi && { naEfi }) }, ip, transaction);
    if (total <= ja) await r.update({ devolucaoAConferirEm: null }, { transaction }); else await registrarDevolucao(r, total, motivo, transaction);
    return tela(r, false);
  });
}
