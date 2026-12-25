/** A aba Resumo: o caminho do dinheiro e a semana até a meta. As mesmas contas de `earnings` e `weekPlan`, em lib/worker.js do front. */
import { Repasse } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { proximoRepasse } from "../../utils/calendario.js";
import { esconderChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { COMBINADO, COMBINADO_CENTAVOS, FEITA, GANHO } from "../../utils/valor-sql.js";
import { chaveDe } from "../pagamentos/pix.service.js";
import { VALEM } from "./ganhos-base.service.js";
import { comItens, consulta, emAberto, ganhoTela, retidos, ultimoQueFalhou } from "./ganhos-lista.service.js";

const soma = (itens) => itens.reduce((t, i) => t + i.centavos, 0);
/** Feito, mas a loja ainda não confirmou as horas. */
const comALoja = (contaId) => consulta(`SELECT m.id AS missao, m.funcao, m.dia, e.nome AS loja, p.situacao = 'analise' AS analise, ${GANHO} AS centavos
  FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id
  WHERE p.conta_id = :contaId AND ${FEITA} AND p.horas_ok_em IS NULL ORDER BY m.inicio_em DESC`, { contaId });
/** Meia hora depois do fim sem registro, a missão já é um problema a resolver e sai da previsão. */
const reservado = async (contaId, ate) => (await consulta(`SELECT count(*) AS n, coalesce(sum(${COMBINADO_CENTAVOS}), 0)::bigint AS tudo,
    coalesce(sum(${COMBINADO_CENTAVOS}) FILTER (WHERE m.dia < :ate AND m.inicio_em + (${COMBINADO} + 30) * interval '1 minute' > :agora), 0)::bigint AS semana
  FROM participacoes p JOIN missoes m ON m.id = p.missao_id
  WHERE p.conta_id = :contaId AND p.situacao IN ('reservada','confirmada','presente') AND m.cancelada_em IS NULL`, { contaId, ate, agora: agora() }))[0];
const recebido = async (contaId) => (await consulta("SELECT count(*) AS n, coalesce(sum(centavos), 0)::bigint AS total FROM repasses WHERE conta_id = :contaId AND situacao IN (:valem)", { contaId, valem: VALEM }))[0];

export async function verGanhos(conta, autonomo) {
  const proximo = proximoRepasse(diaEm(agora()));
  const [abertos, loja, booked, total, { holds, descontados }, adiantados, ultimos, falhou] = await Promise.all([
    emAberto(conta.id), comALoja(conta.id), reservado(conta.id, proximo), recebido(conta.id), retidos(conta.id),
    Repasse.findAll({ where: { contaId: conta.id, tipo: "antecipado", semana: proximo, situacao: VALEM }, order: [["criadoEm", "ASC"]] }).then(comItens),
    Repasse.findAll({ where: { contaId: conta.id, situacao: VALEM }, order: [["dia", "DESC"], ["criadoEm", "DESC"]], limit: 4 }).then(comItens),
    ultimoQueFalhou(conta.id),
  ]);
  const livres = abertos.filter((i) => !i.retido);
  return {
    next: { date: proximo, items: abertos.map(ganhoTela) },
    items: [...loja.map((i) => ({ ...ganhoTela(i), waiting: true, analysis: i.analise, held: false })), ...abertos.map((i) => ({ ...ganhoTela(i), waiting: false, held: i.retido }))],
    ready: reais(soma(livres)), waiting: reais(soma(loja)), held: reais(soma(abertos) - soma(livres)),
    // O crédito corrige um valor antigo: não é da semana.
    advanced: adiantados.filter((a) => !a.credito).flatMap((a) => a.items).reduce((t, i) => t + Math.round(i.pay * 100), 0) / 100,
    planned: reais(booked.semana), booked: { total: reais(booked.tudo), n: booked.n }, received: { total: reais(total.total), n: total.n },
    advances: adiantados, last: ultimos, holds, descontados, falhou,
    meta: conta.preferencias.meta ?? null, pix: esconderChave(chaveDe(autonomo)), pixTipo: autonomo.pixTipo,
  };
}
