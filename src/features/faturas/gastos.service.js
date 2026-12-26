/** A aba Gastos: o que foi trabalhado em um mês, missão por missão, com a taxa aberta. `costRows`, `costSum`, `costBy` e `costMonthsOf` do front, somados no banco. */
import { funcao } from "../../config/funcoes.js";
import { filtroUnidade } from "../../middlewares/perfil.js";
import { mesMais, nomeDoMes } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { comTaxaSql, FEITA, GANHO } from "../../utils/valor-sql.js";
import { gastoDoMes } from "../empresa-missoes/numeros-empresa.service.js";
import { consulta } from "./faturas-lista.service.js";
import { nomesUnidades } from "./faturas-papel.service.js";

const TRABALHADAS = (alcance) => `FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND ${FEITA}
  WHERE m.empresa_id = :empresaId AND m.cancelada_em IS NULL ${alcance.unidadeId ? "AND m.unidade_id = :unidadeId" : ""}`;
const LINHAS = (alcance) => `WITH linhas AS (SELECT m.id, m.dia, m.inicio_em, m.funcao, m.unidade_id AS unidade, count(*)::int AS pessoas, sum(${GANHO})::bigint AS pessoas_centavos, sum(${comTaxaSql(GANHO)})::bigint AS centavos,
    sum((${GANHO})::numeric / m.valor_hora_centavos)::float8 AS horas, bool_or(p.horas_ok_em IS NULL) AS aberta
  ${TRABALHADAS(alcance)} AND m.dia >= CAST(:de AS date) AND m.dia < CAST(:ate AS date) GROUP BY m.id)`;
const duasCasas = (n) => Math.round(n * 100) / 100;
const partes = (l) => ({ pay: reais(l.pessoas_centavos), fee: reais(l.centavos - l.pessoas_centavos), total: reais(l.centavos), hours: l.horas });

/**
 * { mes, nome, meses, soma: { pay, fee, total, hours, open }, booked, porUnidade, porFuncao, itens, proximo, total }.
 * `meses` ignora o filtro de unidade, como na tela. `booked` é o que está reservado, e só existe no mês que corre.
 * `nome` da unidade vem mesmo da que já foi removida: o gasto antigo continua sendo dela.
 */
export async function gastosDaEmpresa(gestor, { mes, unidade, limite, cursor }) {
  const alcance = filtroUnidade(gestor, unidade), dela = filtroUnidade(gestor), hoje = mesDe(diaEm(agora())), qual = mes ?? hoje;
  const valores = { ...alcance, de: `${qual}-01`, ate: `${mesMais(qual, 1)}-01`, limite, cursor };
  const [itens, somas, meses, nomes, { booked }] = await Promise.all([
    consulta(`${LINHAS(alcance)} SELECT * FROM linhas ORDER BY inicio_em DESC, id LIMIT :limite OFFSET :cursor`, valores),
    consulta(`${LINHAS(alcance)} SELECT unidade, funcao, grouping(unidade, funcao) AS grupo, count(*)::int AS n, coalesce(sum(pessoas_centavos), 0)::bigint AS pessoas_centavos, coalesce(sum(centavos), 0)::bigint AS centavos,
      coalesce(sum(horas), 0)::float8 AS horas, count(*) FILTER (WHERE aberta)::int AS abertas FROM linhas GROUP BY GROUPING SETS ((), (unidade), (funcao)) ORDER BY centavos DESC, unidade, funcao`, valores),
    consulta(`SELECT DISTINCT to_char(m.dia, 'YYYY-MM') AS mes ${TRABALHADAS(dela)}`, dela),
    nomesUnidades(gestor.empresaId),
    qual === hoje ? gastoDoMes(alcance) : { booked: 0 },
  ]);
  // grouping: 1 quando a coluna não entrou na conta. 3 é a soma de tudo; 1, por unidade; 2, por função.
  const grupo = (qualGrupo, id, nome) => somas.filter((l) => l.grupo === qualGrupo).map((l) => ({ id: l[id], name: nome(l[id]), value: reais(l.centavos), hours: l.horas, n: l.n }));
  const tudo = somas.find((l) => l.grupo === 3);
  return {
    mes: qual, nome: nomeDoMes(qual), meses: [...new Set([hoje, ...meses.map((l) => l.mes)])].sort().reverse().map((key) => ({ key, name: nomeDoMes(key) })),
    soma: { ...partes(tudo), hours: duasCasas(tudo.horas), open: tudo.abertas }, booked,
    porUnidade: grupo(1, "unidade", (id) => nomes.get(id)), porFuncao: grupo(2, "funcao", (id) => funcao(id)?.nome ?? id),
    ...emPartes(itens.map((l) => ({ id: l.id, date: l.dia, role: l.funcao, unit: l.unidade, people: l.pessoas, ...partes(l), open: l.aberta })), tudo.n, { limite, cursor }),
  };
}
