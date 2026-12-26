/** Unidade com o saldo abaixo da regra SALDO_BAIXO. O aviso à empresa e a lista da equipe usam a mesma conta. */
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { EM_MISSOES, RESERVADO } from "../equipe-dinheiro/equipe-caixa.service.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { FASE_SQL } from "./recarga-fase.js";

/** Só quem já recarregou uma vez: empresa que nunca pôs saldo não está ficando sem. `u` unidades, `e` empresas, `s` o saldo, `r` a última recarga. */
export const COM_SALDO_BAIXO = `FROM unidades u JOIN empresas e ON e.id = u.empresa_id
  JOIN LATERAL (SELECT id FROM movimentos WHERE unidade_id = u.id AND tipo = 'recarga' ORDER BY em DESC, id LIMIT 1) r ON true
  CROSS JOIN LATERAL (SELECT coalesce(sum(centavos), 0)::bigint AS centavos FROM movimentos WHERE unidade_id = u.id) s
  WHERE u.removida_em IS NULL AND e.situacao NOT IN ('desativada','encerrada') AND e.encerramento_pedido_em IS NULL AND s.centavos < :minimo`;
/** Com a fatura ligada, vale a forma de pagar de cada empresa: quem paga por fatura não tem saldo para acabar. */
export const pagaComSaldo = (faturaLigada) => (faturaLigada ? "AND e.modo = 'saldo'" : "");
/** Devolve uma função: unidade → a recarga em aberto, ou null. Se houver mais de uma, a que espera a equipe vem primeiro; depois, a mais nova. */
export async function recargasAbertas(ids) {
  const linhas = ids.length ? await consulta(`SELECT DISTINCT ON (unidade_id) * FROM (SELECT c.id, c.unidade_id, c.centavos, c.criado_em, c.informada_em, ${FASE_SQL} AS fase FROM cobrancas c WHERE c.fatura_id IS NULL AND c.unidade_id IN (:ids) AND c.situacao IN ('aberta','vencida')) x
    WHERE fase IN ('aguardando','conferencia') ORDER BY unidade_id, fase = 'conferencia' DESC, criado_em DESC, id`, { ids, agora: agora() }) : [];
  const de = new Map(linhas.map((c) => [c.unidade_id, { id: c.id, fase: c.fase, valor: reais(c.centavos), criadaEm: c.criado_em, informadaEm: c.informada_em }]));
  return (id) => de.get(id) ?? null;
}
export async function listarSaldosBaixos({ limite, cursor }) {
  const { FATURA_LIGADA, SALDO_BAIXO } = (await regrasAgora()).valores, valores = { minimo: SALDO_BAIXO * 100, agora: agora(), limite, cursor };
  const DE = `${COM_SALDO_BAIXO} ${pagaComSaldo(FATURA_LIGADA)}`;
  const [linhas, [conta]] = await Promise.all([
    consulta(`SELECT u.id, u.nome, e.id AS empresa_id, e.nome AS empresa, e.situacao, s.centavos ${DE} ORDER BY s.centavos, e.nome, u.nome, u.id LIMIT :limite OFFSET :cursor`, valores),
    consulta(`SELECT count(*)::int AS total, count(DISTINCT e.id)::int AS empresas ${DE}`, valores),
  ]);
  const ids = linhas.map((l) => l.id);
  const [reservas, recarga] = await Promise.all([
    !ids.length ? [] : consulta(`SELECT unidade_id AS id, sum(${RESERVADO})::bigint AS centavos FROM (${EM_MISSOES} AND m.paga_antes AND m.unidade_id IN (:ids)) em_missoes GROUP BY 1`, { ...valores, ids }),
    recargasAbertas(ids),
  ]);
  const reservado = new Map(reservas.map((l) => [l.id, l.centavos]));
  return { minimo: SALDO_BAIXO, empresas: conta.empresas, ...emPartes(linhas.map((l) => ({
    empresa: { id: l.empresa_id, nome: l.empresa, situacao: l.situacao }, unidade: { id: l.id, nome: l.nome }, saldo: reais(l.centavos), reservado: reais(reservado.get(l.id) ?? 0), recarga: recarga(l.id),
  })), conta.total, { limite, cursor }) };
}
