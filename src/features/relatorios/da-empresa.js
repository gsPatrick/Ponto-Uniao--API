/** Relatórios da empresa. Quem cuida de uma unidade só vê a dela. Presença nunca diz por que alguém saiu, nem onde mais a pessoa trabalha. */
import { comTaxaSql, DENTRO, FEITA, GANHO } from "../../utils/valor-sql.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { modoDe } from "../../utils/modo.js";
import { DE as ESTORNOS } from "../saldo/estornos.service.js";
import { nomeDe, selo } from "./do-autonomo.js";
import * as x from "./pecas.js";

const TOTAL = comTaxaSql(GANHO);
const LIGA = "FROM missoes m JOIN participacoes p ON p.missao_id = m.id JOIN unidades u ON u.id = m.unidade_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id WHERE m.empresa_id = :empresaId AND m.cancelada_em IS NULL";
const FATURA = [["vencida", "Vencida"], ["aberta", "Em aberto"], ["paga", "Paga"]], TOM_FATURA = { paga: "certo", aberta: "espera" };

export default {
  gastos: {
    nome: "Gastos com missões", precisa: "dinheiro", filtros: ["unidade", "funcao", "situacao", "busca"], situacoes: [["conferida", "Horas confirmadas"], ["conferir", "Horas a conferir"]],
    base: () => `SELECT p.id, m.dia, m.inicio_em AS ordem, m.funcao, m.unidade_id, u.nome AS unidade, ${x.PESSOA} AS pessoa, m.inicio_min, m.duracao_min, ${GANHO} AS pessoas, ${TOTAL} - ${GANHO} AS taxa, ${TOTAL} AS centavos, ${x.HORAS(GANHO)} AS horas,
        CASE WHEN p.horas_ok_em IS NULL THEN 'conferir' ELSE 'conferida' END AS situacao, ${x.PESSOA} AS busca ${LIGA} AND ${FEITA} AND ${x.ENTRE("m.dia")}`,
    somas: [["Total", "sum(centavos)", "brl"], ["Pessoas", "sum(pessoas)", "brl"], [({ taxa }) => taxa, "sum(taxa)", "brl"], ["Horas", "sum(horas)", "h"]],
    linha: (l) => ({ texto: l.pessoa, apoio: x.juntar(x.nomeDaFuncao(l.funcao), l.unidade, x.horas(l.horas)), valor: x.brl(l.centavos), selo: l.situacao === "conferir" && ["Horas a conferir", "espera"] }),
    colunas: [["Data", (l) => l.dia], ["Unidade", (l) => l.unidade], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Pessoa", (l) => l.pessoa], ["Horário", x.horario], ["Pessoa recebe", (l) => x.dinheiro(l.pessoas)], [({ taxa }) => taxa, (l) => x.dinheiro(l.taxa)], ["Total", (l) => x.dinheiro(l.centavos)], ["Horas confirmadas", (l) => (l.situacao === "conferida" ? "Sim" : "Não")]],
  },
  unidades: {
    nome: "Custo por unidade e função", precisa: "dinheiro", filtros: ["unidade", "funcao"], semDia: true,
    base: () => `SELECT m.unidade_id || m.funcao AS id, m.unidade_id, m.funcao, u.nome AS unidade, sum(${TOTAL})::bigint AS centavos, sum(${TOTAL}) AS ordem, sum(${x.HORAS(GANHO)}) AS horas, count(DISTINCT m.id)::int AS missoes, count(*)::int AS pessoas
      ${LIGA} AND ${FEITA} AND ${x.ENTRE("m.dia")} GROUP BY m.unidade_id, m.funcao, u.nome`,
    somas: [["Total", "sum(centavos)", "brl"], ["Missões", "sum(missoes)", "n"], ["Trabalhos", "sum(pessoas)", "n"], ["Horas", "sum(horas)", "h"]],
    linha: (l) => ({ texto: x.juntar(l.unidade, x.nomeDaFuncao(l.funcao)), apoio: x.juntar(x.contar(l.missoes, "missão", "missões"), x.contar(l.pessoas, "trabalho", "trabalhos"), x.horas(l.horas)), valor: x.brl(l.centavos) }),
    colunas: [["Unidade", (l) => l.unidade], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Missões", (l) => l.missoes], ["Trabalhos", (l) => l.pessoas], ["Horas", (l) => x.dinheiro(l.horas * 100)], ["Total", (l) => x.dinheiro(l.centavos)]],
  },
  saldo: {
    nome: "Movimentos do saldo", precisa: "dinheiro", filtros: ["unidade", "situacao"], situacoes: x.MOVIMENTOS,
    base: () => `SELECT v.id, ${x.LOCAL("v.em")} AS dia, v.em AS ordem, v.unidade_id, u.nome AS unidade, v.tipo AS situacao, v.texto, v.detalhe, v.por, v.centavos FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE u.empresa_id = :empresaId AND v.tipo <> 'passagem' AND ${x.ENTRE(x.LOCAL("v.em"))}`,
    somas: [["Diferença no período", "sum(centavos)", "brl"], ["Entrou", "sum(centavos) FILTER (WHERE centavos > 0)", "brl"], ["Saiu", "-sum(centavos) FILTER (WHERE centavos < 0)", "brl"], ["Movimentos", "count(*)", "n"]],
    linha: (l) => ({ texto: x.juntar(nomeDe(x.MOVIMENTOS, l.situacao), l.unidade), apoio: x.juntar(l.texto, l.detalhe, l.por && `por ${l.por}`), valor: x.brl(l.centavos) }),
    colunas: [["Data", (l) => l.dia], ["Unidade", (l) => l.unidade], ["Movimento", (l) => nomeDe(x.MOVIMENTOS, l.situacao)], ["Descrição", (l) => x.juntar(l.texto, l.detalhe)], ["Quem fez", (l) => l.por || "Automático"], ["Valor", (l) => x.dinheiro(l.centavos)]],
  },
  estornos: {
    nome: "Estornos", precisa: "dinheiro", filtros: ["unidade"],
    base: ({ empresa }) => `SELECT e.id, coalesce(e.dia, ${x.LOCAL("e.em")}) AS dia, e.em AS ordem, e.unidade AS unidade_id, u.nome AS unidade, e.motivo, e.detalhe, e.funcao, e.quem, e.centavos FROM (${ESTORNOS[modoDe(empresa)]}) e JOIN unidades u ON u.id = e.unidade WHERE ${x.ENTRE(`coalesce(e.dia, ${x.LOCAL("e.em")})`)}`,
    somas: [["Total que voltou", "sum(centavos)", "brl"], ["Estornos", "count(*)", "n"]],
    linha: (l) => ({ texto: l.motivo, apoio: x.juntar(l.unidade, l.funcao ? x.nomeDaFuncao(l.funcao) : l.detalhe, l.quem), valor: x.brl(l.centavos) }),
    colunas: [["Data", (l) => l.dia], ["Unidade", (l) => l.unidade], ["Motivo", (l) => l.motivo], ["Detalhe", (l) => x.juntar(l.funcao ? x.nomeDaFuncao(l.funcao) : l.detalhe, l.quem)], ["Valor", (l) => x.dinheiro(l.centavos)]],
  },
  faturas: {
    nome: "Faturas", precisa: "dinheiro", filtros: ["unidade", "situacao"], situacoes: FATURA,
    base: () => `SELECT f.id, f.vencimento AS dia, f.vencimento AS ordem, f.unidade_id, u.nome AS unidade, f.competencia, f.total_centavos AS centavos, CASE WHEN f.situacao = 'paga' THEN 'paga' WHEN f.vencimento < :hoje THEN 'vencida' ELSE 'aberta' END AS situacao, f.paga_em
      FROM faturas f LEFT JOIN unidades u ON u.id = f.unidade_id WHERE f.empresa_id = :empresaId AND ${x.ENTRE("f.vencimento")}`,
    somas: [["Total", "sum(centavos)", "brl"], ["Pago", "sum(centavos) FILTER (WHERE situacao = 'paga')", "brl"], ["Falta pagar", "sum(centavos) FILTER (WHERE situacao <> 'paga')", "brl"], ["Faturas", "count(*)", "n"]],
    linha: (l) => ({ texto: nomeDoMes(l.competencia), apoio: x.juntar(l.unidade, `vence em ${x.data(l.dia)}`, l.paga_em && `paga em ${x.data(x.diaDe(l.paga_em))}`), valor: x.brl(l.centavos), selo: selo(FATURA, TOM_FATURA, l) }),
    colunas: [["Mês", (l) => nomeDoMes(l.competencia)], ["Unidade", (l) => l.unidade ?? "Todas"], ["Vencimento", (l) => l.dia], ["Situação", (l) => nomeDe(FATURA, l.situacao)], ["Paga em", (l) => x.diaDe(l.paga_em)], ["Valor", (l) => x.dinheiro(l.centavos)]],
  },
  missoes: {
    nome: "Missões publicadas", filtros: ["unidade", "funcao", "situacao"], situacoes: x.NA_MISSAO,
    base: () => `SELECT m.id, m.dia, m.inicio_em AS ordem, m.funcao, m.unidade_id, u.nome AS unidade, m.inicio_min, m.duracao_min, m.vagas, ${x.LUGARES} AS ocupados, ${x.MISSAO} AS situacao FROM missoes m JOIN unidades u ON u.id = m.unidade_id WHERE m.empresa_id = :empresaId AND ${x.ENTRE("m.dia")}`,
    somas: [["Missões", "count(*)", "n"], ["Lugares", "sum(vagas) FILTER (WHERE situacao <> 'cancelada')", "n"], ["Lugares ocupados", "sum(ocupados) FILTER (WHERE situacao <> 'cancelada')", "n"], ["Canceladas", "count(*) FILTER (WHERE situacao = 'cancelada')", "n"]],
    linha: (l) => ({ texto: x.nomeDaFuncao(l.funcao), apoio: x.juntar(l.unidade, x.horario(l)), valor: `${l.ocupados} de ${l.vagas}`, selo: selo(x.NA_MISSAO, x.TOM_DA_MISSAO, l) }),
    colunas: [["Data", (l) => l.dia], ["Unidade", (l) => l.unidade], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Horário", x.horario], ["Lugares", (l) => l.vagas], ["Ocupados", (l) => l.ocupados], ["Situação", (l) => nomeDe(x.NA_MISSAO, l.situacao)]],
  },
  presenca: {
    nome: "Presença e faltas", filtros: ["unidade", "funcao", "situacao", "busca"], situacoes: x.VEIO,
    base: () => `SELECT p.id, m.dia, m.inicio_em AS ordem, m.funcao, m.unidade_id, u.nome AS unidade, ${x.PESSOA} AS pessoa, m.inicio_min, m.duracao_min, ${x.PRESENCA} AS situacao, ${x.PESSOA} AS busca ${LIGA} AND ${DENTRO} AND ${x.ENTRE("m.dia")}`,
    somas: [["Compareceram", "count(*) FILTER (WHERE situacao = 'veio')", "n"], ["Faltas", "count(*) FILTER (WHERE situacao = 'faltou')", "n"], ["Não entraram", "count(*) FILTER (WHERE situacao = 'barrada')", "n"], ["Reservas", "count(*)", "n"]],
    linha: (l) => ({ texto: l.pessoa, apoio: x.juntar(x.nomeDaFuncao(l.funcao), l.unidade, x.horario(l)), selo: selo(x.VEIO, x.TOM_DA_PRESENCA, l) }),
    colunas: [["Data", (l) => l.dia], ["Unidade", (l) => l.unidade], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Pessoa", (l) => l.pessoa], ["Horário", x.horario], ["Presença", (l) => nomeDe(x.VEIO, l.situacao)]],
  },
  pessoas: {
    nome: "Quem trabalhou", filtros: ["unidade", "funcao", "busca"], semDia: true, dentro: ["unidade", "funcao"],
    base: (_, f) => `SELECT p.conta_id AS id, ${x.PESSOA} AS pessoa, ${x.PESSOA} AS busca, count(*) FILTER (WHERE ${FEITA})::int AS missoes, count(*) FILTER (WHERE ${FEITA}) AS ordem, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas, coalesce(sum(${x.HORAS(GANHO)}) FILTER (WHERE ${FEITA}), 0) AS horas,
        round(avg(nullif(p.nota_pessoa, 0)), 1) AS nota, max(m.dia) FILTER (WHERE ${FEITA}) AS ultima ${LIGA} AND (${FEITA} OR p.situacao = 'falta') AND ${x.ENTRE("m.dia")} ${f.unidade} ${f.funcao} GROUP BY p.conta_id, a.nome`,
    somas: [["Pessoas", "count(*)", "n"], ["Trabalhos feitos", "sum(missoes)", "n"], ["Horas", "sum(horas)", "h"], ["Faltas", "sum(faltas)", "n"]],
    linha: (l) => ({ texto: l.pessoa, apoio: x.juntar(x.horas(l.horas), l.nota && `nota ${x.nota(l.nota)}`, l.faltas > 0 && x.contar(l.faltas, "falta", "faltas"), l.ultima && `última em ${x.data(l.ultima)}`), valor: x.contar(l.missoes, "missão", "missões") }),
    colunas: [["Pessoa", (l) => l.pessoa], ["Missões", (l) => l.missoes], ["Horas", (l) => x.dinheiro(l.horas * 100)], ["Nota média", (l) => (l.nota ? x.nota(l.nota) : "")], ["Faltas", (l) => l.faltas], ["Última missão", (l) => l.ultima ?? ""]],
  },
};
