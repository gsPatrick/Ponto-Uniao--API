/** Em que fila da equipe cada Pix está. Contador, agenda e lista leem daqui, para nunca discordarem. `r` é repasses, `a` é autonomos. */
import { COM_ALERTA } from "./chave-alerta.service.js";

/** O que a equipe paga: o do gateway sai sozinho, a não ser que o dono assuma. */
export const DA_EQUIPE = "(r.modo = 'manual' OR r.espera_motivo = 'equipe')";
/** Do gateway, à espera de alguém: do limite, do saldo, do acesso ou da conferência da chave. `fila` anda sozinha. */
const PARADO = "r.espera_motivo IN ('limite','recusa','chave')";
/** Cada Pix está em uma só. `pixComAlerta` é um recorte das outras: nunca some. */
export const FILAS_DE_PIX = {
  pixDaSemana: `r.situacao = 'enviando' AND r.tipo = 'semanal' AND ${DA_EQUIPE}`,
  antecipacoes: `r.situacao = 'enviando' AND r.tipo = 'antecipado' AND ${DA_EQUIPE}`,
  pixParados: `r.situacao = 'enviando' AND ${PARADO}`,
  pixComFalha: "r.situacao = 'falhou'",
  /** Todos os que esperam a equipe, de uma vez: a aba Para fazer. Junta as três primeiras; não é fila nova, e /filas não a conta. */
  paraFazer: `r.situacao = 'enviando' AND (${DA_EQUIPE} OR ${PARADO})`,
  /** A Efí avisou que voltou, sem dizer quanto: a equipe olha o extrato e registra. Também não é contada por /filas; quem conta é /gateway/conferencia. */
  pixVoltou: "r.devolucao_a_conferir_em IS NOT NULL",
  pixComAlerta: `r.situacao = 'enviando' AND (${DA_EQUIPE} OR ${PARADO}) AND ${COM_ALERTA}`,
};
