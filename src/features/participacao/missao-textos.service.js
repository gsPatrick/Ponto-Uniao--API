import { funcao } from "../../config/funcoes.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm, horaTexto } from "../../utils/tempo.js";

export const quando = (m) => diaCurto(m.dia, diaEm(agora(), m.fuso));
/** "8h às 8h" não diz nada: 24 horas ou mais sempre contam que terminam no dia seguinte. */
export const horario = (m) => `${horaTexto(m.inicioMin)} às ${horaTexto(m.inicioMin + m.duracaoMin)}${m.duracaoMin >= 1440 ? " do dia seguinte" : ""}`;
/** "Caixa, Hoje, 14h às 18h": é o {missao} dos avisos. */
export const missaoEscrita = (m) => `${funcao(m.funcao).nome}, ${quando(m)}, ${horario(m)}`;
export const detalheMissao = (m) => `${funcao(m.funcao).nome}, ${quando(m)}`;
