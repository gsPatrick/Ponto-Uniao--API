/** O começo e o fim de toda ação do autônomo: achar a parte dele, agir com a missão travada e devolver a missão nova. */
import { regrasDe } from "../../config/regras-versoes.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { combinado } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm, horaTexto, minutosDe } from "../../utils/tempo.js";
import { relogio } from "../../utils/relato.js";
import { avisar } from "../avisos/avisar.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { CAIU, comMissao, dentro, EQUIPE, perdeuLugar } from "../participacao/participacao.service.js";
import { verMissao } from "./lista-autonomo.service.js";

const MIN = 6e4;
export const emHoras = (n) => `${String(n).replace(".", ",")} ${n === 1 ? "hora" : "horas"}`;
export const daqui = (quando, minutos) => new Date(quando.getTime() + minutos * MIN);
/** Minutos que faltam para começar; negativo se já começou. */
export const faltam = (m, quando = agora()) => (m.inicioEm - quando) / MIN;
export const fimDe = (m, p) => daqui(m.inicioEm, combinado(m, p));
/** Pela regra da missão, e não pela de hoje. */
export const abreEntrada = (m) => daqui(m.inicioEm, -regrasDe(m.regraVersao, m.funcao).ENTRADA_ANTES_MIN);
/** "hoje, às 15h30" */
export const momento = (m, quando) => `${diaCurto(diaEm(quando, m.fuso), diaEm(agora(), m.fuso)).toLowerCase()}, às ${horaTexto(minutosDe(relogio(m, quando)))}`;
/** Veio da fila do celular, feita sem internet. */
export const daFila = (feito) => !!feito.informado || feito.foraDoPrazo;

export function minhaParte(m, contaId) {
  const p = dentro(m).find((x) => x.contaId === contaId);
  if (p) return p;
  const perdida = m.participacoes.findLast((x) => x.contaId === contaId && perdeuLugar(x));
  if (perdida) {
    const { CONFIRMA_ATE_H, SUSPENSAO_SEM_CONFIRMAR_H } = regrasDe(perdida.regraVersao, m.funcao);
    throw naoPermitido("perdeu-lugar", `Faltou confirmar a presença até ${emHoras(CONFIRMA_ATE_H)} antes, e o lugar foi liberado. ${SUSPENSAO_SEM_CONFIRMAR_H ? "Suas reservas ficaram suspensas, mas não conta" : "Não conta"} como falta.`);
  }
  if (m.participacoes.some((x) => x.contaId === contaId && x.situacao === "perdeu" && x.antes === EQUIPE)) throw naoPermitido("reserva-cancelada", "Sua reserva foi cancelada. Isso não conta como falta. Se tiver dúvida, fale com o suporte.");
  if (m.participacoes.some((x) => x.contaId === contaId && x.antes === CAIU)) throw naoPermitido("reserva-caiu", "Esta reserva caiu por causa de uma falta em outra missão.");
  throw naoExiste("Não encontramos esta missão nas suas reservas.");
}
/** fn(missao, minha, transaction). O que ela devolver entra na resposta. */
export const agir = ({ conta, autonomo }, id, fn) => comMissao(id, async (m, transaction) => {
  const p = minhaParte(m, conta.id);
  if (m.canceladaEm) throw naoPermitido("cancelada", "A loja cancelou esta missão. Não conta como falta.");
  const extra = await fn(m, p, transaction);
  return { ...verMissao(m, autonomo), ...extra };
});
export const avisarLoja = (m, { modelo, dados, permissao = "missoes", chave }, transaction) =>
  avisar({ empresa: m.empresaId, unidade: m.unidadeId, permissao, modelo, dados: { missao: missaoEscrita(m), ...dados }, missao: m.id, chave }, transaction);
