/** As sete situações de uma recarga, iguais para a empresa e para a equipe. Quem informou que pagou nunca vence: espera a conferência. */
import { agora } from "../../utils/relogio.js";

export const FASES = ["aguardando", "conferencia", "confirmada", "diferente", "recusada", "vencida", "cancelada"];
export function faseDe(c) {
  if (c.situacao === "paga") return c.recebidoCentavos && c.recebidoCentavos !== c.centavos ? "diferente" : "confirmada";
  if (["recusada", "cancelada"].includes(c.situacao)) return c.situacao;
  if (c.informadaEm) return "conferencia";
  return c.situacao === "vencida" || c.venceEm <= agora() ? "vencida" : "aguardando";
}
/** A mesma escolha, no banco. Mudou acima, muda aqui. Usa o apelido `c` e o valor `:agora`. */
export const FASE_SQL = `CASE WHEN c.situacao = 'paga' THEN CASE WHEN c.recebido_centavos <> c.centavos THEN 'diferente' ELSE 'confirmada' END WHEN c.situacao IN ('recusada','cancelada') THEN c.situacao
  WHEN c.informada_em IS NOT NULL THEN 'conferencia' WHEN c.situacao = 'vencida' OR c.vence_em <= :agora THEN 'vencida' ELSE 'aguardando' END`;
export const papelDaRecarga = (id) => `recarga:${id}`;
