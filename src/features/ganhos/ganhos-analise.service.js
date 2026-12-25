/** Aba Análise: de onde vem o dinheiro, e as semanas do gráfico. Só o que já foi recebido, somado no banco. */
import { funcao } from "../../config/funcoes.js";
import { diasEntre, mesMais } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe, somarDias } from "../../utils/tempo.js";
import { MES_DO_PIX as MES, RECEBIDO, VALEM } from "./ganhos-base.service.js";
import { consulta } from "./ganhos-lista.service.js";
import { proximoPix } from "./repasse-previsto.service.js";
import { SEMANAS_GRAFICO } from "./ganhos.constants.js";

const DE = `FROM repasses r JOIN ganhos g ON g.repasse_id = r.id JOIN missoes m ON m.id = g.missao_id JOIN empresas e ON e.id = m.empresa_id
  WHERE r.conta_id = :contaId AND r.situacao IN (:recebido)`;
const SOMAS = "count(DISTINCT m.id) AS n, sum(g.centavos)::bigint AS centavos, sum(g.centavos::numeric / m.valor_hora_centavos)::float AS horas";

/**
 * Semana sem Pix entra vazia: o gráfico nunca fica pela metade. A última é o próximo Pix.
 * O dia do repasse pode ter mudado no meio: cada Pix fica no dia dele, e só um vão maior que uma semana é preenchido.
 */
export async function semanas(contaId) {
  const [pagas, proximo] = await Promise.all([
    consulta("SELECT r.id, r.dia, r.centavos, r.situacao, (SELECT count(*) FROM ganhos g WHERE g.repasse_id = r.id) AS n FROM repasses r WHERE r.conta_id = :contaId AND r.tipo = 'semanal' AND r.situacao IN (:valem) ORDER BY r.dia DESC", { contaId, valem: VALEM }),
    proximoPix(contaId),
  ]);
  const lista = [{ date: proximo.date, total: reais(proximo.centavos), n: proximo.n, next: true }];
  const vazia = () => lista.unshift({ date: somarDias(lista[0].date, -7), total: 0, n: 0, empty: true });
  for (const p of pagas) {
    while (diasEntre(p.dia, lista[0].date) > 10) vazia();
    lista.unshift({ id: p.id, date: p.dia, total: reais(p.centavos), n: p.n, situacao: p.situacao });
  }
  while (lista.length < SEMANAS_GRAFICO) vazia();
  return lista;
}
export async function analise(contaId, periodo) {
  const mes = mesDe(diaEm(agora()));
  const alvo = { mes, anterior: mesMais(mes, -1), tudo: null }[periodo];
  const valores = { contaId, recebido: RECEBIDO, valem: VALEM, alvo, passado: mesMais(mes, -1) };
  const [grupos, [antes], [caminho], weeks] = await Promise.all([
    // Os três cortes em uma leitura só. A linha sem nenhum grupo é o total.
    consulta(`SELECT m.funcao, extract(dow FROM m.dia)::int AS dia, e.id AS empresa, max(e.nome) AS loja, grouping(m.funcao) AS sem_funcao, grouping(extract(dow FROM m.dia)::int) AS sem_dia, grouping(e.id) AS sem_loja, ${SOMAS}
      ${DE} ${alvo ? `AND ${MES} = :alvo` : ""} GROUP BY GROUPING SETS ((m.funcao), (extract(dow FROM m.dia)::int), (e.id), ()) ORDER BY centavos DESC`, valores),
    consulta(`SELECT coalesce(sum(g.centavos), 0)::bigint AS centavos ${DE} AND ${MES} = :passado`, valores),
    consulta(`SELECT count(*) AS n, coalesce(sum(r.centavos), 0)::bigint AS centavos FROM repasses r WHERE r.conta_id = :contaId AND r.situacao IN (:valem) AND r.situacao NOT IN (:recebido) ${alvo ? `AND ${MES} = :alvo` : ""}`, valores),
    semanas(contaId),
  ]);
  const tela = (l, id, name) => ({ id, name, n: l.n, hours: l.horas, value: reais(l.centavos), perHour: l.horas ? Math.round(l.centavos / l.horas) / 100 : 0 });
  const tudo = grupos.find((l) => l.sem_funcao && l.sem_dia && l.sem_loja);
  const dias = Array(7).fill(0);
  for (const l of grupos) if (!l.sem_dia) dias[l.dia] = reais(l.centavos);
  return {
    periodo, total: reais(tudo?.centavos ?? 0), aCaminho: { total: reais(caminho.centavos), n: caminho.n }, antes: periodo === "mes" ? reais(antes.centavos) : 0, missoes: tudo?.n ?? 0, horas: tudo?.horas ?? 0,
    porHora: tudo?.horas ? Math.round(tudo.centavos / tudo.horas) / 100 : 0, porMissao: tudo?.n ? Math.round(tudo.centavos / tudo.n) / 100 : 0,
    funcoes: grupos.filter((l) => !l.sem_funcao).map((l) => tela(l, l.funcao, funcao(l.funcao).nome)),
    dias, lojas: grupos.filter((l) => !l.sem_loja).map((l) => tela(l, l.empresa, l.loja)), semanas: weeks,
  };
}
