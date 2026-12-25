/** A aba Resumo: o caminho do dinheiro e a semana até a meta. As mesmas contas de `earnings` e `weekPlan`, em lib/worker.js do front. */
import { Repasse } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { esconderChave } from "../../utils/pix.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { COMBINADO, COMBINADO_CENTAVOS, FEITA, GANHO } from "../../utils/valor-sql.js";
import { chaveDe } from "../pagamentos/pix.service.js";
import { RECEBIDO, VALEM, proximoTela } from "./ganhos-base.service.js";
import { comItens, consulta, emAberto, ganhoTela, retidos, ultimoQueFalhou } from "./ganhos-lista.service.js";
import { proximoPix } from "./repasse-previsto.service.js";

const soma = (itens) => itens.reduce((t, i) => t + i.centavos, 0);
/** Feito, mas a loja ainda não confirmou as horas. */
const comALoja = (contaId) => consulta(`SELECT m.id AS missao, m.funcao, m.dia, e.nome AS loja, p.situacao = 'analise' AS analise, ${GANHO} AS centavos
  FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id
  WHERE p.conta_id = :contaId AND ${FEITA} AND p.horas_ok_em IS NULL ORDER BY m.inicio_em DESC`, { contaId });
/** Passada a hora-limite do check-out sem registro, a missão já é um problema a resolver e sai da previsão. */
const reservado = async (contaId, ate) => (await consulta(`SELECT count(*) AS n, coalesce(sum(${COMBINADO_CENTAVOS}), 0)::bigint AS tudo,
    coalesce(sum(${COMBINADO_CENTAVOS}) FILTER (WHERE m.dia < :ate AND m.inicio_em + (${COMBINADO} + ${regraSql("SAIDA_ATE_MIN", "m.regra_versao", "m.funcao")}) * interval '1 minute' > :agora), 0)::bigint AS semana
  FROM participacoes p JOIN missoes m ON m.id = p.missao_id
  WHERE p.conta_id = :contaId AND p.situacao IN ('reservada','confirmada','presente') AND m.cancelada_em IS NULL`, { contaId, ate, agora: agora() }))[0];
const recebido = async (contaId) => (await consulta(`SELECT count(*) FILTER (WHERE situacao IN (:recebido)) AS n, coalesce(sum(centavos) FILTER (WHERE situacao IN (:recebido)), 0)::bigint AS total,
    count(*) FILTER (WHERE situacao NOT IN (:recebido)) AS "nCaminho", coalesce(sum(centavos) FILTER (WHERE situacao NOT IN (:recebido)), 0)::bigint AS caminho
  FROM repasses WHERE conta_id = :contaId AND situacao IN (:valem)`, { contaId, valem: VALEM, recebido: RECEBIDO }))[0];

export async function verGanhos(conta, autonomo) {
  const pix = await proximoPix(conta.id), proximo = pix.date;
  const [abertos, loja, booked, total, { holds, descontados }, adiantados, ultimos, falhou] = await Promise.all([
    emAberto(conta.id), comALoja(conta.id), reservado(conta.id, proximo), recebido(conta.id), retidos(conta.id),
    Repasse.findAll({ where: { contaId: conta.id, tipo: "antecipado", semana: proximo, situacao: VALEM }, order: [["criadoEm", "ASC"]] }).then(comItens),
    Repasse.findAll({ where: { contaId: conta.id, situacao: VALEM }, order: [["dia", "DESC"], ["criadoEm", "DESC"]], limit: 4 }).then(comItens),
    ultimoQueFalhou(conta.id),
  ]);
  const livres = abertos.filter((i) => !i.retido);
  return {
    next: proximoTela(pix, abertos),
    items: [...loja.map((i) => ({ ...ganhoTela(i), waiting: true, analysis: i.analise, held: false })), ...abertos.map((i) => ({ ...ganhoTela(i), waiting: false, held: i.retido }))],
    ready: reais(soma(livres)), waiting: reais(soma(loja)), held: reais(soma(abertos) - soma(livres)),
    // O crédito corrige um valor antigo: não é da semana.
    advanced: adiantados.filter((a) => !a.credito).flatMap((a) => a.items).reduce((t, i) => t + Math.round(i.pay * 100), 0) / 100,
    planned: reais(booked.semana), booked: { total: reais(booked.tudo), n: booked.n }, received: { total: reais(total.total), n: total.n }, sending: { total: reais(total.caminho), n: total.nCaminho },
    advances: adiantados, last: ultimos, holds, descontados, falhou,
    meta: conta.preferencias.meta ?? null, pix: esconderChave(chaveDe(autonomo)), pixTipo: autonomo.pixTipo,
  };
}
