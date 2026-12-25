/**
 * Os avisos que mais de uma feature manda. O texto é o de config/conteudo/avisos.js, que a equipe troca. Quem faz a ação chama na mesma transação, e a chave impede repetir.
 */
import { diaMes } from "../../utils/calendario.js";
import { FUSO, diaEm, horaTexto, minutosDe, momentoEm } from "../../utils/tempo.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { avisar } from "./avisar.service.js";

/** "26/12, às 14h30" */
export const diaEHora = (quando, fuso = FUSO) => `${diaMes(diaEm(quando, fuso))}, às ${horaTexto(minutosDe(momentoEm(quando, fuso).slice(11)))}`;

/** r: o repasse. A equipe marcou o Pix como feito. `idExterno` muda a cada reenvio: o Pix que voltou e saiu de novo avisa de novo. */
export const avisarPixFeito = (r, transaction) => avisar({ conta: r.contaId, modelo: r.tipo === "antecipado" ? "antecipacao" : "pix", chave: `pix:${r.idExterno}` }, transaction);
/** `vez` muda a cada tentativa: o mesmo repasse pode voltar de novo. */
export const avisarPixDevolvido = (r, vez, transaction) => avisar({ conta: r.contaId, modelo: "pix-voltou", chave: `pix-falhou:${vez}` }, transaction);

/** c: a cobrança da recarga. */
const daRecarga = (c, aviso, transaction) => avisar({ empresa: c.empresaId, unidade: c.unidadeId, permissao: "dinheiro", ...aviso }, transaction);
export const avisarRecargaConfirmada = (c, transaction) => daRecarga(c, { modelo: "recarga-confirmada", chave: `recarga-paga:${c.id}` }, transaction);
export const avisarRecargaRecusada = (c, motivo, transaction) => daRecarga(c, { modelo: motivo ? "recarga-recusada-motivo" : "recarga-recusada", dados: { motivo }, chave: `recarga-recusada:${c.id}` }, transaction);

/** por: "falta" ou "sem-confirmar". ate: o instante em que a pessoa volta a reservar. chave: única por suspensão. */
export const avisarSuspensao = ({ conta, por, ate, missao, chave }, transaction) => avisar({
  conta, modelo: `suspensa-${por}`, dados: { missao: missaoEscrita(missao), ate: diaEHora(ate, missao.fuso) }, missao: missao.id, chave: `suspensao-inicio:${chave}`,
}, transaction);
