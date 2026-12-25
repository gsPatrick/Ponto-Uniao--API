/**
 * Contestação aceita vira crédito. Na fatura aberta, entra na hora. Na já paga, entra na próxima fatura,
 * ou no saldo da unidade se a empresa paga antes. O id do item é o da contestação: o mesmo crédito nunca entra duas vezes.
 */
import { Cobranca, Fatura, FaturaItem } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { pagaAntes } from "../../utils/modo.js";
import { agora } from "../../utils/relogio.js";
import { lancar } from "../saldo/saldo-lancar.service.js";
import { liberarSePagou } from "./bloqueio.service.js";
import { consulta } from "./faturas-lista.service.js";

export const porCredito = (c, faturaId) => ({ id: c.id, faturaId, participacaoId: null, missaoId: c.missao, minutos: 0, centavos: -c.centavos, texto: "Crédito de contestação" });
/** Aceitos em fatura já paga e ainda não usados. O que não couber na fatura espera a seguinte. */
export const creditosPendentes = (empresaId, transaction) => consulta(`SELECT c.id, c.credito_centavos AS centavos, i.missao_id AS missao, m.unidade_id AS unidade
  FROM contestacoes c JOIN fatura_itens i ON i.id = c.fatura_item_id JOIN missoes m ON m.id = i.missao_id
  WHERE c.empresa_id = :empresaId AND c.tipo = 'fatura' AND c.situacao = 'aceita' AND c.credito_centavos > 0
    AND NOT EXISTS (SELECT 1 FROM fatura_itens u WHERE u.id = c.id) AND NOT EXISTS (SELECT 1 FROM movimentos v WHERE v.chave = 'contestacao:' || c.id) ORDER BY c.respondida_em`, { empresaId }, transaction);

/** Chamar com a empresa travada. */
export async function creditar(empresa, contestacao, { missao, unidade, detalhe }, transaction) {
  const c = { id: contestacao.id, missao, centavos: contestacao.creditoCentavos };
  const f = await Fatura.findByPk(contestacao.faturaId, { lock: true, transaction });
  if (f.situacao === "paga") {
    if (pagaAntes(empresa)) await lancar({ unidadeId: unidade, tipo: "estorno", centavos: c.centavos, texto: "Contestação aceita", detalhe, missaoId: missao, chave: `contestacao:${c.id}` }, transaction);
    return;
  }
  if (c.centavos > f.totalCentavos) throw naoPermitido("credito-alto", "O crédito é maior que o valor da fatura.", { campo: "credito" });
  const total = f.totalCentavos - c.centavos;
  await FaturaItem.create(porCredito(c, f.id), { transaction });
  // O código antigo tem o valor velho: a empresa gera outro.
  await Cobranca.update({ situacao: "cancelada" }, { where: { faturaId: f.id, situacao: "aberta" }, transaction });
  await f.update({ totalCentavos: total, ...(!total && { situacao: "paga", pagaEm: agora(), metodo: "credito" }) }, { transaction });
  if (!total) await liberarSePagou(empresa, transaction);
}
