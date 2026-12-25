/** O `issue` do front: a pessoa ou a loja diz os horários e o outro lado confere. */
import { Historico } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { comDia, minutosDoRelato, relogio } from "../../utils/relato.js";
import { diaEm } from "../../utils/tempo.js";

/** As horas saem sempre daqui, nunca da tela. */
export const horasDoRelato = (m, p, relato) => minutosDoRelato(m, p, relato) / 60;
export const acertoDaPessoa = (m, p, { kind, from, to, outDay, reason, text }) =>
  ({ kind, from, to, ...comDia(m, p, outDay), hours: horasDoRelato(m, p, { from, to, outDay }), reason, text, on: diaEm(agora(), m.fuso), stage: "loja" });
/** O mesmo, a partir dos instantes registrados. `auto` diz à tela que foi o servidor, e que a pessoa ainda pode corrigir. */
export const novoAcerto = (m, p, { de, ate, ...resto }) => ({ ...acertoDaPessoa(m, p, { ...resto, from: relogio(m, de), to: relogio(m, ate), ...comDia(m, p, diaEm(ate, m.fuso)) }), auto: true });

/** Acertos que o servidor abriu sozinho, com o que veio da fila. A pessoa ainda pode completar ou trocar. */
export const SOZINHO = { entrada: "entrada-em-analise", saida: "saida-em-analise" };
export async function abertoSozinho(p, acoes, transaction) {
  if (p.situacao !== "analise" || p.acerto?.stage !== "loja") return false;
  const ultimo = await Historico.findOne({ where: { participacaoId: p.id }, order: [["id", "DESC"]], transaction });
  return acoes.includes(ultimo?.acao);
}
