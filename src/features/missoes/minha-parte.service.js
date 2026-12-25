/** O começo e o fim de toda ação do autônomo: achar a parte dele, agir com a missão travada e devolver a missão nova. */
import { ENTRADA_ANTES_MIN } from "../../config/regras.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { combinado } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm, horaTexto, minutosDe } from "../../utils/tempo.js";
import { relogio } from "../../utils/relato.js";
import { avisar } from "../avisos/avisar.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { comMissao, dentro, perdeuLugar } from "../participacao/participacao.service.js";
import { verMissao } from "./lista-autonomo.service.js";

const MIN = 6e4;
export const daqui = (quando, minutos) => new Date(quando.getTime() + minutos * MIN);
/** Minutos que faltam para começar; negativo se já começou. */
export const faltam = (m, quando = agora()) => (m.inicioEm - quando) / MIN;
export const fimDe = (m, p) => daqui(m.inicioEm, combinado(m, p));
export const abreEntrada = (m) => daqui(m.inicioEm, -ENTRADA_ANTES_MIN);
/** "hoje, às 15h30" */
export const momento = (m, quando) => `${diaCurto(diaEm(quando, m.fuso), diaEm(agora(), m.fuso)).toLowerCase()}, às ${horaTexto(minutosDe(relogio(m, quando)))}`;
/** Veio da fila do celular, feita sem internet. */
export const daFila = (feito) => !!feito.informado || feito.foraDoPrazo;

export function minhaParte(m, contaId) {
  const p = dentro(m).find((x) => x.contaId === contaId);
  if (p) return p;
  if (m.participacoes.some((x) => x.contaId === contaId && perdeuLugar(x))) throw naoPermitido("perdeu-lugar", "Faltou confirmar a presença até 2 horas antes, e o lugar foi liberado. Não conta como falta.");
  throw naoExiste("Não encontramos esta missão nas suas reservas.");
}
/** fn(missao, minha, transaction). O que ela devolver entra na resposta. */
export const agir = ({ conta, autonomo }, id, fn) => comMissao(id, async (m, transaction) => {
  const p = minhaParte(m, conta.id);
  if (m.canceladaEm) throw naoPermitido("cancelada", "A loja cancelou esta missão. Não conta como falta.");
  const extra = await fn(m, p, transaction);
  return { ...verMissao(m, autonomo), ...extra };
});
export const avisarLoja = (m, { tipo = "evento", permissao = "missoes", titulo, resto, chave }, transaction) =>
  avisar({ empresa: m.empresaId, unidade: m.unidadeId, permissao, tipo, titulo, texto: resumoMissao(m, resto), missao: m.id, chave }, transaction);
