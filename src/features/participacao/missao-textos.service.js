import { funcao } from "../../config/funcoes.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm, horaTexto } from "../../utils/tempo.js";

export const quando = (m) => diaCurto(m.dia, diaEm(agora(), m.fuso));
export const horario = (m) => `${horaTexto(m.inicioMin)} às ${horaTexto(m.inicioMin + m.duracaoMin)}`;
/** "Caixa, Hoje, 14h às 18h. Resto do texto" */
export const resumoMissao = (m, resto = "") => `${funcao(m.funcao).nome}, ${quando(m)}, ${horario(m)}.${resto ? ` ${resto}` : ""}`;
export const detalheMissao = (m) => `${funcao(m.funcao).nome}, ${quando(m)}`;
