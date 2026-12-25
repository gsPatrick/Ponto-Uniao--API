/**
 * O texto dos avisos que mais de uma feature manda. Quem faz a ação chama na mesma transação, e a chave impede repetir.
 * Valor, documento e código ficam de fora: a tela bloqueada está à vista. A taxa da empresa nunca é dita ao autônomo.
 */
import { diaMes } from "../../utils/calendario.js";
import { FUSO, diaEm, horaTexto, minutosDe, momentoEm } from "../../utils/tempo.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { avisar } from "./avisar.service.js";

/** "26/12, às 14h30" */
export const diaEHora = (quando, fuso = FUSO) => `${diaMes(diaEm(quando, fuso))}, às ${horaTexto(minutosDe(momentoEm(quando, fuso).slice(11)))}`;

/** r: o repasse. A equipe marcou o Pix como feito. `idExterno` muda a cada reenvio: o Pix que voltou e saiu de novo avisa de novo. */
export const avisarPixFeito = (r, transaction) => avisar({
  conta: r.contaId, chave: `pix:${r.idExterno}`,
  ...(r.tipo === "antecipado" ? { tipo: "antecipacao", titulo: "Sua antecipação foi paga", texto: "O Pix já saiu. Toque para ver as missões dele." } : { tipo: "pix", titulo: "Seu Pix foi enviado", texto: "Toque para ver o que entrou nele." }),
}, transaction);
/** `vez` muda a cada tentativa: o mesmo repasse pode voltar de novo. */
export const avisarPixDevolvido = (r, vez, transaction) => avisar({ conta: r.contaId, tipo: "pixVoltou", titulo: "O Pix voltou", texto: "Confira a sua chave Pix em Ganhos. O valor não se perdeu.", chave: `pix-falhou:${vez}` }, transaction);

/** c: a cobrança da recarga. */
export const avisarRecargaConfirmada = (c, transaction) => avisar({ empresa: c.empresaId, unidade: c.unidadeId, permissao: "dinheiro", tipo: "recarga", titulo: "Saldo adicionado", texto: "A recarga foi confirmada e já pode ser usada.", chave: `recarga-paga:${c.id}` }, transaction);
export const avisarRecargaRecusada = (c, motivo, transaction) => avisar({ empresa: c.empresaId, unidade: c.unidadeId, permissao: "dinheiro", tipo: "recarga", titulo: "A recarga não foi confirmada", texto: motivo || "Não achamos o pagamento. Confira e fale com o suporte.", chave: `recarga-recusada:${c.id}` }, transaction);

const POR_QUE = { falta: "Você faltou à missão.", "sem-confirmar": "Faltou confirmar a presença, e o lugar foi liberado. Não conta como falta." };
/** por: "falta" ou "sem-confirmar". ate: o instante em que a pessoa volta a reservar. chave: única por suspensão. */
export const avisarSuspensao = ({ conta, por, ate, missao, chave }, transaction) => avisar({
  conta, tipo: "suspensao", titulo: "Suas reservas estão suspensas", texto: resumoMissao(missao, `${POR_QUE[por]} Você volta a reservar em ${diaEHora(ate, missao.fuso)}.`), missao: missao.id, chave: `suspensao-inicio:${chave}`,
}, transaction);
