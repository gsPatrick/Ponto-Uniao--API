/** Aba Análise: de onde vem o dinheiro, e as semanas do gráfico. Só o que já foi recebido, somado no banco. */
import { funcao } from "../../config/funcoes.js";
import { mesMais, proximoRepasse } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe, somarDias } from "../../utils/tempo.js";
import { VALEM } from "./ganhos-base.service.js";
import { consulta } from "./ganhos-lista.service.js";
import { SEMANAS_GRAFICO } from "./ganhos.constants.js";

const DE = `FROM repasses r JOIN ganhos g ON g.repasse_id = r.id JOIN missoes m ON m.id = g.missao_id JOIN empresas e ON e.id = m.empresa_id
  WHERE r.conta_id = :contaId AND r.situacao IN (:valem)`;
const SOMAS = "count(*) AS n, sum(g.centavos)::bigint AS centavos, sum(g.centavos::numeric / m.valor_hora_centavos)::float AS horas";
const MES = "to_char(r.dia, 'YYYY-MM')";

/** Semana sem Pix entra vazia: o gráfico nunca fica pela metade. A última é o próximo Pix. */
export async function semanas(contaId) {
  const proximo = proximoRepasse(diaEm(agora()));
  const [pagas, [aberto]] = await Promise.all([
    consulta("SELECT r.id, r.dia, r.centavos, (SELECT count(*) FROM ganhos g WHERE g.repasse_id = r.id) AS n FROM repasses r WHERE r.conta_id = :contaId AND r.tipo = 'semanal' AND r.situacao IN (:valem) ORDER BY r.dia", { contaId, valem: VALEM }),
    consulta("SELECT count(*) AS n, coalesce(sum(g.centavos), 0)::bigint AS centavos FROM ganhos g WHERE g.conta_id = :contaId AND g.repasse_id IS NULL AND NOT EXISTS (SELECT 1 FROM retencoes x WHERE x.ganho_id = g.id AND x.situacao IN ('analise','contestado'))", { contaId }),
  ]);
  const porDia = new Map(pagas.map((p) => [p.dia, p]));
  const lista = [];
  for (let dia = somarDias(proximo, -7); lista.length < SEMANAS_GRAFICO - 1 || (pagas.length && dia >= pagas[0].dia); dia = somarDias(dia, -7)) {
    const p = porDia.get(dia);
    lista.unshift(p ? { id: p.id, date: dia, total: reais(p.centavos), n: p.n } : { date: dia, total: 0, n: 0, empty: true });
  }
  return [...lista, { date: proximo, total: reais(aberto.centavos), n: aberto.n, next: true }];
}
export async function analise(contaId, periodo) {
  const mes = mesDe(diaEm(agora()));
  const alvo = { mes, anterior: mesMais(mes, -1), tudo: null }[periodo];
  const valores = { contaId, valem: VALEM, alvo, passado: mesMais(mes, -1) };
  const [grupos, [antes], weeks] = await Promise.all([
    // Os três cortes em uma leitura só. A linha sem nenhum grupo é o total.
    consulta(`SELECT m.funcao, extract(dow FROM m.dia)::int AS dia, e.id AS empresa, max(e.nome) AS loja, grouping(m.funcao) AS sem_funcao, grouping(extract(dow FROM m.dia)::int) AS sem_dia, grouping(e.id) AS sem_loja, ${SOMAS}
      ${DE} ${alvo ? `AND ${MES} = :alvo` : ""} GROUP BY GROUPING SETS ((m.funcao), (extract(dow FROM m.dia)::int), (e.id), ()) ORDER BY centavos DESC`, valores),
    consulta(`SELECT coalesce(sum(g.centavos), 0)::bigint AS centavos ${DE} AND ${MES} = :passado`, valores),
    semanas(contaId),
  ]);
  const tela = (l, id, name) => ({ id, name, n: l.n, hours: l.horas, value: reais(l.centavos), perHour: l.horas ? Math.round(l.centavos / l.horas) / 100 : 0 });
  const tudo = grupos.find((l) => l.sem_funcao && l.sem_dia && l.sem_loja);
  const dias = Array(7).fill(0);
  for (const l of grupos) if (!l.sem_dia) dias[l.dia] = reais(l.centavos);
  return {
    periodo, total: reais(tudo?.centavos ?? 0), antes: periodo === "mes" ? reais(antes.centavos) : 0, missoes: tudo?.n ?? 0, horas: tudo?.horas ?? 0,
    porHora: tudo?.horas ? Math.round(tudo.centavos / tudo.horas) / 100 : 0, porMissao: tudo?.n ? Math.round(tudo.centavos / tudo.n) / 100 : 0,
    funcoes: grupos.filter((l) => !l.sem_funcao).map((l) => tela(l, l.funcao, funcao(l.funcao).nome)),
    dias, lojas: grupos.filter((l) => !l.sem_loja).map((l) => tela(l, l.empresa, l.loja)), semanas: weeks,
  };
}
