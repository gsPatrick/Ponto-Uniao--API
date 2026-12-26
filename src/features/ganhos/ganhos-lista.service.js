/** Ganhos e Pix no formato das telas (mapa, 4.4). `id` e `key` são a missão: é por ela que a tela liga tudo. */
import { Op, QueryTypes } from "sequelize";
import { Repasse, sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, momentoEm } from "../../utils/tempo.js";
import { regrasDe } from "../regras/regras.service.js";

export const consulta = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
/** `due` é o dia em que o valor cai, como a tela separa os Pix: o que ficou para trás sai hoje, a mesma conta de `proximoPix`. */
const naoAntes = (dia) => { const hoje = diaEm(agora()); return dia < hoje ? hoje : dia; };
/** A parte que voltou de um Pix tem `id` e `key` próprios, porque a mesma missão já está no Pix pago. Para antecipar, vale sempre `mission`. */
/** As horas e o adicional vão junto: a missão antiga já não está na lista que a tela recebe. */
export const ganhoTela = (l) => ({ id: l.volta ? l.ganho : l.missao, key: l.volta ? l.ganho : l.missao, mission: l.missao, role: l.funcao, place: l.loja, date: l.dia, pay: reais(l.centavos), ...(l.hora > 0 && { hours: Math.round((l.centavos * 60) / l.hora) / 60 }), ...(l.adicional > 0 && { bonus: l.adicional }), ...(l.previsto && { repasse: l.previsto, due: naoAntes(l.previsto) }), ...(l.volta && { note: "Voltou de um Pix" }) });
const LIGA = "JOIN missoes m ON m.id = g.missao_id JOIN empresas e ON e.id = m.empresa_id";
const RETIDO = "SELECT 1 FROM retencoes x WHERE x.ganho_id = g.id AND x.situacao IN ('analise','contestado')";

/** Confirmados e ainda não pagos. `repasse` é o dia gravado em cada um. */
export const emAberto = (contaId, { livres = false } = {}, transaction) => consulta(`
  SELECT g.id, g.id AS ganho, g.volta_de IS NOT NULL AS volta, g.modo, g.missao_id AS missao, g.centavos, g.repasse_previsto AS previsto, m.funcao, m.dia, e.nome AS loja, m.valor_hora_centavos AS hora, m.adicional, EXISTS (${RETIDO}) AS retido
  FROM ganhos g ${LIGA} WHERE g.conta_id = :contaId AND g.repasse_id IS NULL
  ${livres ? `AND NOT EXISTS (${RETIDO})` : ""}
  ORDER BY m.inicio_em DESC`, { contaId }, transaction);

const CREDITO = /^cred-([0-9a-f-]{36})-\d+$/;
export const ehCredito = (idExterno) => CREDITO.test(idExterno);
/** Junta os itens de vários Pix em uma consulta só. O crédito de contestação não tem ganho: o item vem da contestação. */
export async function comItens(repasses) {
  if (!repasses.length) return [];
  const creditos = new Map(repasses.filter((r) => ehCredito(r.idExterno)).map((r) => [r.idExterno.match(CREDITO)[1], r.id]));
  const linhas = await consulta(`SELECT g.repasse_id AS repasse, g.id AS ganho, g.volta_de IS NOT NULL AS volta, g.missao_id AS missao, g.centavos, m.funcao, m.dia, e.nome AS loja, m.valor_hora_centavos AS hora, m.adicional, m.inicio_em AS em FROM ganhos g ${LIGA} WHERE g.repasse_id IN (:ids) ORDER BY m.inicio_em`, { ids: repasses.map((r) => r.id) });
  if (creditos.size) for (const l of await consulta(`SELECT c.id, g.missao_id AS missao, c.credito_centavos AS centavos, m.funcao, m.dia, e.nome AS loja FROM contestacoes c JOIN ganhos g ON g.id = c.ganho_id ${LIGA} WHERE c.id IN (:ids)`, { ids: [...creditos.keys()] })) linhas.push({ ...l, centavos: repasses.find((r) => r.id === creditos.get(l.id)).centavos, repasse: creditos.get(l.id), credito: true });
  const itens = new Map(repasses.map((r) => [r.id, []]));
  for (const l of linhas) itens.get(l.repasse).push({ ...ganhoTela(l), ...(l.credito && { note: "Crédito de contestação", credito: true }) });
  return repasses.map((r) => pixTela(r, itens.get(r.id)));
}
/** O último Pix devolvido, enquanto nenhum outro foi pedido depois. Os valores já estão no próximo; a pessoa precisa saber e conferir a chave. */
export async function ultimoQueFalhou(contaId) {
  const r = await Repasse.findOne({ where: { contaId, situacao: "falhou" }, order: [["atualizadoEm", "DESC"]] });
  if (!r || await Repasse.count({ where: { contaId, situacao: ["pago", "enviando"], criadoEm: { [Op.gt]: r.atualizadoEm } } })) return null;
  return (await comItens([r]))[0];
}
export const pixTela = (r, items) => ({
  id: r.id, date: r.dia, fee: reais(r.taxaCentavos), total: reais(r.centavos), items, early: r.tipo === "antecipado", ...(r.semana && { week: r.semana }), ...(ehCredito(r.idExterno) && { credito: true }),
  // O dia em que o dinheiro caiu, em Brasília. É ele que diz o mês; `date` é o dia do repasse.
  ...(r.situacao === "pago" && r.pagoEm && { paidOn: diaEm(r.pagoEm) }),
  situacao: r.situacao, idBanco: r.idExterno, fimAFim: r.fimAFim ?? null, chave: r.chaveMascarada, ...(r.esperaMotivo && r.esperaMotivo !== "fila" && { espera: "Seu Pix está na fila. O valor está guardado." }), ...(r.motivo && { motivo: r.motivo }),
  // O prazo e a porcentagem são os do dia do pedido.
  ...(r.previstoEm && { ate: momentoEm(r.previstoEm), until: momentoEm(r.previstoEm), pct: regrasDe(r.regraVersao).TAXA_ANTECIPACAO_PCT }),
});
/** Os valores retidos. O que terminou em desconto vem separado: a tela só conhece analise, contestado e liberado. */
export async function retidos(contaId) {
  const linhas = await consulta(`SELECT r.id, g.missao_id AS missao, g.id AS ganho, g.volta_de IS NOT NULL AS volta, m.funcao, m.dia, e.nome AS loja, g.centavos, coalesce(p.valor_centavos, g.centavos) AS combinado, r.motivo, r.situacao, r.texto,
    to_char(r.criado_em AT TIME ZONE m.fuso, 'YYYY-MM-DD') AS desde, to_char(r.resolvida_em AT TIME ZONE m.fuso, 'YYYY-MM-DD') AS fim
    FROM retencoes r JOIN ganhos g ON g.id = r.ganho_id ${LIGA} JOIN participacoes p ON p.id = g.participacao_id WHERE g.conta_id = :contaId ORDER BY r.criado_em DESC`, { contaId });
  const tela = (l) => ({ id: l.id, key: l.volta ? l.ganho : l.missao, mission: l.missao, role: l.funcao, place: l.loja, date: l.dia, value: reais(l.centavos), reason: l.motivo, on: l.desde, stage: l.situacao, text: l.texto, ...(l.fim && { freed: l.fim }) });
  return { holds: linhas.filter((l) => l.situacao !== "descontado").map(tela), descontados: linhas.filter((l) => l.situacao === "descontado").map((l) => ({ ...tela(l), discount: reais(l.combinado - l.centavos) })) };
}
