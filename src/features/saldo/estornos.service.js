/** O que voltou para o saldo e, em quem paga por fatura, o que deixou de ser cobrado: `refunded` e `notCharged` do front. */
import { funcao } from "../../config/funcoes.js";
import { nomeDaTaxa } from "../conteudo/emissor.service.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { nomesUnidades } from "../faturas/faturas-papel.service.js";
import { partesCsv, partesDe } from "./saldo-partes.service.js";
import { noAlcance } from "../../middlewares/perfil.js";
import { reais } from "../../utils/horas.js";
import { modoDe } from "../../utils/modo.js";
import { emPartes } from "../../utils/paginar.js";
import { planilha, Valor } from "../../utils/planilha.js";
import { agora } from "../../utils/relogio.js";
import { momentoEm } from "../../utils/tempo.js";
import { COMBINADO_CENTAVOS, comTaxaSql, DENTRO, GANHO, VAGA } from "../../utils/valor-sql.js";

const SALDO = `SELECT v.id::text AS id, v.unidade_id AS unidade, v.texto AS motivo, v.centavos, v.em, u.fuso, NULL::date AS dia, v.por, v.detalhe, NULL AS funcao, NULL AS quem, NULL::bigint AS vagas, v.chave, v.tipo, v.missao_id, v.participacao_id
  FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE v.tipo = 'estorno' AND u.empresa_id = :empresaId`;
const LINHA = "m.unidade_id AS unidade, %M AS motivo, %V AS centavos, m.inicio_em AS em, m.fuso, m.dia, '' AS por, '' AS detalhe, m.funcao";
const linha = (motivo, valor) => LINHA.replace("%M", motivo).replace("%V", valor);
const NOSSAS = "m.empresa_id = :empresaId AND NOT m.paga_antes";
/** Vaga vazia só conta depois que a missão acaba. Hora não trabalhada, só depois de conferida: antes o valor ainda pode mudar. */
const FATURA = `
  SELECT m.id || '-cancelada' AS id, ${linha("'Missão cancelada'", `${comTaxaSql(VAGA)} * m.vagas`)}, NULL AS quem, m.vagas::bigint AS vagas FROM missoes m WHERE ${NOSSAS} AND m.cancelada_em IS NOT NULL
  UNION ALL SELECT * FROM (SELECT m.id || '-vazias' AS id, ${linha("'Lugares não ocupados'", `${comTaxaSql(VAGA)} * (m.vagas - count(p.id))`)}, NULL AS quem, m.vagas - count(p.id) AS vagas FROM missoes m LEFT JOIN participacoes p ON p.missao_id = m.id AND ${DENTRO}
    WHERE ${NOSSAS} AND m.cancelada_em IS NULL AND m.inicio_em <= :agora GROUP BY m.id HAVING m.vagas > count(p.id) AND (m.fim_em < :agora OR bool_and(p.situacao IN ('finalizada','falta','barrada')))) vazias
  UNION ALL SELECT m.id || '-' || p.conta_id, ${linha("CASE p.situacao WHEN 'falta' THEN 'Falta' ELSE 'Não entrou na loja' END", comTaxaSql(VAGA))}, a.nome, NULL FROM missoes m JOIN participacoes p ON p.missao_id = m.id JOIN autonomos a ON a.conta_id = p.conta_id
    WHERE ${NOSSAS} AND m.cancelada_em IS NULL AND p.situacao IN ('falta','barrada')
  UNION ALL SELECT m.id || '-' || p.conta_id, ${linha("'Horas não trabalhadas'", `${comTaxaSql(COMBINADO_CENTAVOS)} - ${comTaxaSql(GANHO)}`)}, a.nome, NULL FROM missoes m JOIN participacoes p ON p.missao_id = m.id JOIN autonomos a ON a.conta_id = p.conta_id
    WHERE ${NOSSAS} AND m.cancelada_em IS NULL AND p.situacao = 'finalizada' AND p.horas_ok_em IS NOT NULL AND ${COMBINADO_CENTAVOS} > ${GANHO}`;
export const DE = { saldo: SALDO, fatura: FATURA };
const plural = (n) => `${n} ${n === 1 ? "lugar" : "lugares"}`;
const tela = (l) => ({
  id: l.id, unit: l.unidade, reason: l.motivo, value: reais(l.centavos), at: l.dia ?? momentoEm(new Date(l.em), l.fuso), by: l.por,
  detail: l.funcao ? [funcao(l.funcao).nome, l.quem ?? plural(l.vagas)].join(", ") : l.detalhe,
});
const filtro = (gestor, { unidade, motivo }) => {
  if (unidade) noAlcance(gestor, unidade);
  const alvo = unidade ?? gestor.unidadeId;
  return { valores: { empresaId: gestor.empresaId, agora: agora(), alvo, motivo }, onde: alvo ? "WHERE unidade = :alvo" : "", so: motivo ? `${alvo ? "AND" : "WHERE"} motivo = :motivo` : "" };
};
const partesDoSaldo = async (origem, linhas) => (origem === "saldo" ? partesDe(linhas) : new Map());
/** Sem escolher, a origem segue o jeito de pagar da empresa. A soma e os motivos ignoram o filtro de motivo, como na tela. */
export async function estornos(gestor, { origem = modoDe(gestor.empresa), limite, cursor, ...q }) {
  const { valores, onde, so } = filtro(gestor, q);
  const outra = origem === "saldo" ? "fatura" : "saldo";
  const [motivos, itens, [resto]] = await Promise.all([
    consulta(`SELECT motivo, count(*) AS n, sum(centavos)::bigint AS centavos FROM (${DE[origem]}) x ${onde} GROUP BY motivo ORDER BY centavos DESC, motivo`, valores),
    consulta(`SELECT * FROM (${DE[origem]}) x ${onde} ${so} ORDER BY em DESC, id LIMIT :limite OFFSET :cursor`, { ...valores, limite, cursor }),
    consulta(`SELECT count(*) AS n FROM (${DE[outra]}) x ${gestor.unidadeId ? "WHERE unidade = :alvo" : ""}`, { ...valores, alvo: gestor.unidadeId }),
  ]);
  const partes = await partesDoSaldo(origem, itens);
  const total = motivos.filter((m) => !q.motivo || m.motivo === q.motivo).reduce((t, m) => t + m.n, 0);
  return {
    ...emPartes(itens.map((l) => ({ ...tela(l), ...partes.get(l.id) })), total, { limite, cursor }), origem, soma: reais(motivos.reduce((t, m) => t + m.centavos, 0)),
    motivos: motivos.map((m) => ({ id: m.motivo, name: m.motivo, n: m.n, value: reais(m.centavos) })), temOutra: resto.n > 0,
  };
}
export async function estornosCsv(gestor, { origem = modoDe(gestor.empresa), ...q }) {
  const { valores, onde, so } = filtro(gestor, q);
  const [linhas, nomes] = await Promise.all([consulta(`SELECT * FROM (${DE[origem]}) x ${onde} ${so} ORDER BY em DESC, id`, valores), nomesUnidades(gestor.empresaId)]);
  const partes = await partesDoSaldo(origem, linhas);
  return planilha(["Data", "Unidade", "Motivo", "Detalhe", "Pessoas", await nomeDaTaxa(), "Valor"], linhas.map((l) => [tela(l).at.replace("T", " "), nomes.get(l.unidade), l.motivo, tela(l).detail, ...partesCsv(partes.get(l.id)), new Valor(l.centavos)]));
}
