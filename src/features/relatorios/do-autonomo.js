/** Relatórios de quem trabalha. Só os dados da própria pessoa, e nunca a taxa da empresa: nem na tela, nem no arquivo. */
import { FEITA, GANHO } from "../../utils/valor-sql.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { MES_DO_PIX } from "../ganhos/ganhos-base.service.js";
import { nomeDoMes } from "../../utils/calendario.js";
import * as x from "./pecas.js";

const MINHAS = "FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id WHERE p.conta_id = :contaId";
const DIA_DO_PIX = MES_DO_PIX.replace(/^to_char\(/, "").replace(/, 'YYYY-MM'\)$/, "");
const TIPO = { semanal: "Repasse da semana", antecipado: "Antecipação" };

export default {
  ganhos: {
    nome: "Missões feitas", filtros: ["funcao", "situacao", "busca"], situacoes: [["conferida", "Horas confirmadas"], ["conferir", "Horas a confirmar"]],
    base: () => `SELECT p.id, m.dia, m.inicio_em AS ordem, m.funcao, e.nome AS loja, m.inicio_min, m.duracao_min, ${GANHO} AS centavos, ${x.HORAS(GANHO)} AS horas, CASE WHEN p.horas_ok_em IS NULL THEN 'conferir' ELSE 'conferida' END AS situacao, e.nome AS busca
      ${MINHAS} AND m.cancelada_em IS NULL AND ${FEITA} AND ${x.ENTRE("m.dia")}`,
    somas: [["Valor das missões", "sum(centavos)", "brl"], ["Missões", "count(*)", "n"], ["Horas", "sum(horas)", "h"], ["Horas a confirmar", "count(*) FILTER (WHERE situacao = 'conferir')", "n"]],
    linha: (l) => ({ texto: x.nomeDaFuncao(l.funcao), apoio: x.juntar(l.loja, x.horario(l), x.horas(l.horas)), valor: x.brl(l.centavos), selo: l.situacao === "conferir" && ["Horas a confirmar", "espera"] }),
    colunas: [["Data", (l) => l.dia], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Loja", (l) => l.loja], ["Horário", x.horario], ["Horas", (l) => x.dinheiro(l.horas * 100)], ["Valor", (l) => x.dinheiro(l.centavos)], ["Horas confirmadas", (l) => (l.situacao === "conferida" ? "Sim" : "Não")]],
  },
  recebimentos: {
    nome: "Pix recebidos", filtros: ["situacao"], situacoes: x.PAGAMENTOS,
    base: () => `SELECT r.id, ${DIA_DO_PIX} AS dia, r.criado_em AS ordem, r.tipo, r.centavos, r.taxa_centavos AS taxa, r.situacao, (SELECT count(*) FROM ganhos g WHERE g.repasse_id = r.id)::int AS missoes
      FROM repasses r WHERE r.conta_id = :contaId AND r.situacao IN ('pago','enviando') AND ${x.ENTRE(DIA_DO_PIX)}`,
    somas: [["Recebido", "sum(centavos) FILTER (WHERE situacao = 'pago')", "brl"], ["A caminho", "sum(centavos) FILTER (WHERE situacao = 'enviando')", "brl"], ["Taxa de antecipação", "sum(taxa)", "brl"], ["Pix", "count(*)", "n"]],
    linha: (l) => ({ texto: TIPO[l.tipo], apoio: x.juntar(l.missoes > 0 && x.contar(l.missoes, "missão", "missões"), l.taxa > 0 && `taxa de ${x.brl(l.taxa)}`), valor: x.brl(l.centavos), selo: l.situacao === "enviando" && ["A caminho", "espera"] }),
    colunas: [["Data", (l) => l.dia], ["Tipo", (l) => TIPO[l.tipo]], ["Missões", (l) => l.missoes], ["Taxa de antecipação", (l) => x.dinheiro(l.taxa)], ["Valor", (l) => x.dinheiro(l.centavos)], ["Situação", (l) => (l.situacao === "pago" ? "Recebido" : "A caminho")]],
  },
  meses: {
    nome: "Mês a mês", filtros: [], semDia: true,
    base: () => `SELECT mes AS id, mes AS ordem, sum(n)::int AS missoes, sum(ganho)::bigint AS ganho, sum(horas) AS horas, sum(pix)::bigint AS centavos FROM (
        SELECT to_char(m.dia, 'YYYY-MM') AS mes, 1 AS n, ${GANHO} AS ganho, ${x.HORAS(GANHO)} AS horas, 0 AS pix ${MINHAS} AND m.cancelada_em IS NULL AND ${FEITA} AND ${x.ENTRE("m.dia")}
        UNION ALL SELECT ${MES_DO_PIX}, 0, 0, 0, r.centavos FROM repasses r WHERE r.conta_id = :contaId AND r.situacao = 'pago' AND ${x.ENTRE(DIA_DO_PIX)}) t GROUP BY mes`,
    somas: [["Recebido", "sum(centavos)", "brl"], ["Valor das missões", "sum(ganho)", "brl"], ["Missões", "sum(missoes)", "n"], ["Horas", "sum(horas)", "h"]],
    linha: (l) => ({ texto: nomeDoMes(l.id), apoio: x.juntar(x.contar(l.missoes, "missão", "missões"), l.horas > 0 && x.horas(l.horas), `${x.brl(l.ganho)} em missões`), valor: x.brl(l.centavos) }),
    colunas: [["Mês", (l) => nomeDoMes(l.id)], ["Missões", (l) => l.missoes], ["Horas", (l) => x.dinheiro(l.horas * 100)], ["Valor das missões", (l) => x.dinheiro(l.ganho)], ["Recebido por Pix", (l) => x.dinheiro(l.centavos)]],
  },
  presenca: {
    nome: "Presença", filtros: ["funcao", "situacao", "busca"], situacoes: x.VEIO_OU_SAIU,
    base: () => `SELECT p.id, m.dia, m.inicio_em AS ordem, m.funcao, e.nome AS loja, m.inicio_min, m.duracao_min, ${x.PRESENCA} AS situacao, e.nome AS busca ${MINHAS} AND m.cancelada_em IS NULL AND ${x.COM_CULPA} AND ${x.ENTRE("m.dia")}`,
    somas: [["Compareceu", "count(*) FILTER (WHERE situacao = 'veio')", "n"], ["Faltas", "count(*) FILTER (WHERE situacao = 'faltou')", "n"], ["Cancelou", "count(*) FILTER (WHERE situacao = 'cancelou')", "n"], ["Reservas", "count(*)", "n"]],
    linha: (l) => ({ texto: x.nomeDaFuncao(l.funcao), apoio: x.juntar(l.loja, x.horario(l)), selo: selo(x.VEIO_OU_SAIU, x.TOM_DA_PRESENCA, l) }),
    colunas: [["Data", (l) => l.dia], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Loja", (l) => l.loja], ["Horário", x.horario], ["Presença", (l) => nomeDe(x.VEIO_OU_SAIU, l.situacao)]],
  },
  gastos: {
    nome: "Gastos anotados", filtros: ["situacao", "busca"], situacoes: async () => (await conteudoAtual()).opcoes.gastos.map((g) => [g.id, g.nome]),
    base: () => `SELECT g.id, g.dia, g.criado_em AS ordem, g.tipo AS situacao, g.centavos, g.nota, g.nota AS busca FROM gastos g WHERE g.conta_id = :contaId AND ${x.ENTRE("g.dia")}`,
    somas: [["Total de gastos", "sum(centavos)", "brl"], ["Anotações", "count(*)", "n"]],
    linha: (l, { situacoes }) => ({ texto: nomeDe(situacoes, l.situacao), apoio: l.nota, valor: x.brl(l.centavos) }),
    colunas: [["Data", (l) => l.dia], ["Tipo", (l, { situacoes }) => nomeDe(situacoes, l.situacao)], ["Anotação", (l) => l.nota], ["Valor", (l) => x.dinheiro(l.centavos)]],
  },
  avaliacoes: {
    nome: "Avaliações recebidas", filtros: ["funcao", "situacao", "busca"], situacoes: [["5", "5 estrelas"], ["4", "4 estrelas"], ["3", "3 estrelas"], ["2", "2 estrelas"], ["1", "1 estrela"]],
    base: () => `SELECT p.id, m.dia, m.inicio_em AS ordem, m.funcao, e.nome AS loja, p.nota_pessoa AS nota, p.nota_pessoa::text AS situacao, p.nota_pessoa_texto AS texto, e.nome || ' ' || p.nota_pessoa_texto AS busca ${MINHAS} AND p.nota_pessoa > 0 AND ${x.ENTRE("m.dia")}`,
    somas: [["Nota média", "round(avg(nota), 1)", "nota"], ["Avaliações", "count(*)", "n"], ["Com 5 estrelas", "count(*) FILTER (WHERE nota = 5)", "n"]],
    linha: (l) => ({ texto: x.juntar(l.loja, x.nomeDaFuncao(l.funcao)), apoio: l.texto, valor: x.estrelas(l.nota) }),
    colunas: [["Data", (l) => l.dia], ["Loja", (l) => l.loja], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Estrelas", (l) => l.nota], ["Comentário", (l) => l.texto]],
  },
};
export const nomeDe = (lista, id) => lista.find(([i]) => i === id)?.[1] ?? "Outro";
export const selo = (lista, tom, l) => [nomeDe(lista, l.situacao), tom[l.situacao] ?? "alerta"];
