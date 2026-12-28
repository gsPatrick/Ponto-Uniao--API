/** Relatórios da administração: a plataforma inteira, com o que cada empresa e cada pessoa fez. */
import { verCnpj } from "../../utils/documentos.js";
import { comTaxaSql, FEITA } from "../../utils/valor-sql.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { EM_MISSOES, RESERVADO } from "../equipe-dinheiro/equipe-caixa.service.js";
import { FASE_SQL } from "../saldo/recarga-fase.js";
import { nomeDe, selo } from "./do-autonomo.js";
import * as x from "./pecas.js";

const TAXA = `(${comTaxaSql("p.valor_centavos")} - p.valor_centavos)`;
const LIGA = "FROM missoes m JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id";
const PIX = [["enviando", "Falta pagar"], ["pago", "Feito"], ["falhou", "Devolvido"]], TIPO = { semanal: "Repasse da semana", antecipado: "Antecipação" };
const FASES = [["aguardando", "Esperando pagamento"], ["conferencia", "Para conferir"], ["confirmada", "Confirmada"], ["diferente", "Confirmada com outro valor"], ["recusada", "Recusada"], ["vencida", "Vencida"], ["cancelada", "Cancelada"]];
const FATURA = [["vencida", "Vencida"], ["aberta", "Em aberto"], ["paga", "Paga"]];
const EMPRESA = [["ativa", "Ativa"], ["bloqueada", "Bloqueada"], ["desativada", "Desativada"], ["encerrada", "Encerrada"]], CONTA = [["ativa", "Ativa"], ["desativada", "Desativada"]];
const PEDIDO = [["enviado", "Esperando resposta"], ["atendimento", "Em atendimento"], ["respondido", "Respondido"], ["encerrado", "Encerrado"]], GRUPO = { suporte: "Suporte", lgpd: "Dados pessoais", seguro: "Seguro", conta: "Revisão da conta" };
const LADO = [["pessoa", "A loja avaliou a pessoa"], ["loja", "A pessoa avaliou a loja"]];
const ESTRELAS = (lado, nota, texto, de, para) => `SELECT p.id::text || '-${lado}' AS id, m.dia, m.inicio_em AS ordem, m.funcao, '${lado}' AS situacao, ${nota} AS nota, ${texto} AS texto, ${de} AS de, ${para} AS para, e.nome || ' ' || coalesce(a.nome, '') AS busca
  FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id WHERE ${nota} > 0 AND ${x.ENTRE("m.dia")}`;
const certo = { pago: "certo", paga: "certo", confirmada: "certo", diferente: "certo", ativa: "certo", respondido: "certo", encerrado: "certo", enviando: "espera", aberta: "espera", conferencia: "espera", aguardando: "espera", atendimento: "espera" };

export default {
  ganho: {
    nome: "Ganho por empresa", filtros: ["busca"], semDia: true,
    base: () => `SELECT e.id::text AS id, e.nome, e.nome AS busca, count(DISTINCT m.id)::int AS missoes, sum(p.valor_centavos)::bigint AS pessoas, sum(${TAXA})::bigint AS centavos, sum(${TAXA}) AS ordem
        FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id WHERE p.horas_ok_em IS NOT NULL AND ${x.ENTRE(x.LOCAL("p.horas_ok_em"))} GROUP BY e.id, e.nome
      UNION ALL SELECT 'antecipacoes', 'Antecipações', 'Antecipações', 0, 0, sum(taxa_centavos)::bigint, sum(taxa_centavos) FROM repasses WHERE tipo = 'antecipado' AND situacao = 'pago' AND taxa_centavos > 0 AND ${x.ENTRE(x.LOCAL("pago_em"))} HAVING count(*) > 0`,
    somas: [["Ganho do Ponto União", "sum(centavos)", "brl"], ["De missões", "sum(centavos) FILTER (WHERE id <> 'antecipacoes')", "brl"], ["De antecipações", "sum(centavos) FILTER (WHERE id = 'antecipacoes')", "brl"], ["Pago às pessoas", "sum(pessoas)", "brl"]],
    linha: (l) => ({ texto: l.nome, apoio: l.id === "antecipacoes" ? "Taxa de quem recebeu antes" : x.juntar(x.contar(l.missoes, "missão", "missões"), `${x.brl(l.pessoas)} das pessoas`), valor: x.brl(l.centavos) }),
    colunas: [["De onde veio", (l) => l.nome], ["Missões", (l) => l.missoes || ""], ["Valor das pessoas", (l) => x.dinheiro(l.pessoas)], ["Ganho", (l) => x.dinheiro(l.centavos)]],
  },
  pix: {
    nome: "Pix para as pessoas", filtros: ["situacao", "busca"], situacoes: PIX,
    base: () => `SELECT r.id, r.dia, r.criado_em AS ordem, r.tipo, r.situacao, r.centavos, r.taxa_centavos AS taxa, r.pago_em, r.modo, ${x.PESSOA} AS pessoa, ${x.PESSOA} AS busca FROM repasses r LEFT JOIN autonomos a ON a.conta_id = r.conta_id WHERE ${x.ENTRE("r.dia")}`,
    somas: [["Pago", "sum(centavos) FILTER (WHERE situacao = 'pago')", "brl"], ["Falta pagar", "sum(centavos) FILTER (WHERE situacao = 'enviando')", "brl"], ["Devolvido", "sum(centavos) FILTER (WHERE situacao = 'falhou')", "brl"], ["Pix", "count(*)", "n"]],
    linha: (l) => ({ texto: l.pessoa, apoio: x.juntar(TIPO[l.tipo], l.modo === "automatico" ? "pela Efí" : "manual", l.taxa > 0 && `taxa de ${x.brl(l.taxa)}`, l.pago_em && `pago em ${x.data(x.diaDe(l.pago_em))}`), valor: x.brl(l.centavos), selo: selo(PIX, certo, l) }),
    colunas: [["Data", (l) => l.dia], ["Pessoa", (l) => l.pessoa], ["Tipo", (l) => TIPO[l.tipo]], ["Situação", (l) => nomeDe(PIX, l.situacao)], ["Como sai", (l) => (l.modo === "automatico" ? "Automático, pela Efí" : "Manual")], ["Pago em", (l) => x.diaDe(l.pago_em)], ["Taxa de antecipação", (l) => x.dinheiro(l.taxa)], ["Valor", (l) => x.dinheiro(l.centavos)]],
  },
  recargas: {
    nome: "Recargas das empresas", filtros: ["situacao", "busca"], situacoes: FASES,
    base: () => `SELECT c.id, ${x.LOCAL("c.criado_em")} AS dia, c.criado_em AS ordem, e.nome AS empresa, u.nome AS unidade, c.centavos AS pedido, CASE WHEN c.situacao = 'paga' THEN coalesce(c.recebido_centavos, c.centavos) ELSE 0 END AS centavos, ${FASE_SQL} AS situacao, c.modo, e.nome || ' ' || e.razao AS busca
      FROM cobrancas c JOIN empresas e ON e.id = c.empresa_id JOIN unidades u ON u.id = c.unidade_id WHERE c.fatura_id IS NULL AND ${x.ENTRE(x.LOCAL("c.criado_em"))}`,
    somas: [["Entrou no saldo", "sum(centavos)", "brl"], ["Pedido", "sum(pedido)", "brl"], ["Recargas", "count(*)", "n"], ["Para conferir", "count(*) FILTER (WHERE situacao = 'conferencia')", "n"]],
    linha: (l) => ({ texto: l.empresa, apoio: x.juntar(l.unidade, l.modo === "automatico" ? "pela Efí" : "manual", l.situacao === "diferente" && `pediu ${x.brl(l.pedido)}`), valor: x.brl(l.centavos || l.pedido), selo: selo(FASES, certo, l) }),
    colunas: [["Data", (l) => l.dia], ["Empresa", (l) => l.empresa], ["Unidade", (l) => l.unidade], ["Situação", (l) => nomeDe(FASES, l.situacao)], ["Como entrou", (l) => (l.modo === "automatico" ? "Automática, pela Efí" : "Manual")], ["Valor pedido", (l) => x.dinheiro(l.pedido)], ["Entrou no saldo", (l) => x.dinheiro(l.centavos)]],
  },
  saldos: {
    nome: "Saldo de cada unidade", filtros: ["busca"], semDia: true, semPeriodo: true,
    base: () => `SELECT u.id, e.nome AS empresa, u.nome AS unidade, coalesce(s.centavos, 0)::bigint AS centavos, coalesce(s.centavos, 0) AS ordem, coalesce(r.centavos, 0)::bigint AS reservado, e.nome || ' ' || u.nome AS busca FROM unidades u JOIN empresas e ON e.id = u.empresa_id
      LEFT JOIN (SELECT unidade_id, sum(centavos) AS centavos FROM movimentos GROUP BY 1) s ON s.unidade_id = u.id LEFT JOIN (SELECT unidade_id, sum(${RESERVADO}) AS centavos FROM (${EM_MISSOES}) z WHERE paga_antes GROUP BY 1) r ON r.unidade_id = u.id
      WHERE (u.removida_em IS NULL AND e.situacao <> 'encerrada') OR coalesce(s.centavos, 0) <> 0 OR coalesce(r.centavos, 0) <> 0`,
    somas: [["Saldo das empresas", "sum(centavos) FILTER (WHERE centavos > 0)", "brl"], ["Reservado em missões", "sum(reservado)", "brl"], ["Devendo", "-sum(centavos) FILTER (WHERE centavos < 0)", "brl"], ["Unidades", "count(*)", "n"]],
    linha: (l) => ({ texto: l.empresa, apoio: x.juntar(l.unidade, l.reservado > 0 && `${x.brl(l.reservado)} em missões`), valor: x.brl(l.centavos) }),
    colunas: [["Empresa", (l) => l.empresa], ["Unidade", (l) => l.unidade], ["Saldo", (l) => x.dinheiro(l.centavos)], ["Reservado em missões", (l) => x.dinheiro(l.reservado)]],
  },
  faturas: {
    nome: "Faturas das empresas", filtros: ["situacao", "busca"], situacoes: FATURA,
    base: () => `SELECT f.id, f.vencimento AS dia, f.vencimento AS ordem, f.competencia, e.nome AS empresa, e.nome || ' ' || e.razao AS busca, f.total_centavos AS centavos, f.paga_em, CASE WHEN f.situacao = 'paga' THEN 'paga' WHEN f.vencimento < :hoje THEN 'vencida' ELSE 'aberta' END AS situacao
      FROM faturas f JOIN empresas e ON e.id = f.empresa_id WHERE ${x.ENTRE("f.vencimento")}`,
    somas: [["Total", "sum(centavos)", "brl"], ["Pago", "sum(centavos) FILTER (WHERE situacao = 'paga')", "brl"], ["Falta receber", "sum(centavos) FILTER (WHERE situacao <> 'paga')", "brl"], ["Faturas", "count(*)", "n"]],
    linha: (l) => ({ texto: l.empresa, apoio: x.juntar(nomeDoMes(l.competencia), `vence em ${x.data(l.dia)}`), valor: x.brl(l.centavos), selo: selo(FATURA, certo, l) }),
    colunas: [["Empresa", (l) => l.empresa], ["Mês", (l) => nomeDoMes(l.competencia)], ["Vencimento", (l) => l.dia], ["Situação", (l) => nomeDe(FATURA, l.situacao)], ["Paga em", (l) => x.diaDe(l.paga_em)], ["Valor", (l) => x.dinheiro(l.centavos)]],
  },
  missoes: {
    nome: "Missões", filtros: ["funcao", "situacao", "busca"], situacoes: x.NA_MISSAO,
    base: () => `SELECT m.id, m.dia, m.inicio_em AS ordem, m.funcao, e.nome AS empresa, u.nome AS unidade, m.inicio_min, m.duracao_min, m.vagas, ${x.LUGARES} AS ocupados, ${x.MISSAO} AS situacao, e.nome || ' ' || u.nome AS busca ${LIGA} WHERE ${x.ENTRE("m.dia")}`,
    somas: [["Missões", "count(*)", "n"], ["Lugares", "sum(vagas) FILTER (WHERE situacao <> 'cancelada')", "n"], ["Lugares ocupados", "sum(ocupados) FILTER (WHERE situacao <> 'cancelada')", "n"], ["Canceladas", "count(*) FILTER (WHERE situacao = 'cancelada')", "n"]],
    linha: (l) => ({ texto: l.empresa, apoio: x.juntar(x.nomeDaFuncao(l.funcao), l.unidade, x.horario(l)), valor: `${l.ocupados} de ${l.vagas}`, selo: selo(x.NA_MISSAO, x.TOM_DA_MISSAO, l) }),
    colunas: [["Data", (l) => l.dia], ["Empresa", (l) => l.empresa], ["Unidade", (l) => l.unidade], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Horário", x.horario], ["Lugares", (l) => l.vagas], ["Ocupados", (l) => l.ocupados], ["Situação", (l) => nomeDe(x.NA_MISSAO, l.situacao)]],
  },
  funcoes: {
    nome: "Procura por função", filtros: ["funcao"], semDia: true,
    base: () => `SELECT funcao AS id, funcao, count(*)::int AS missoes, count(*) AS ordem, sum(vagas)::int AS vagas, sum(ocupados)::int AS ocupados FROM (SELECT m.funcao, m.vagas, ${x.LUGARES} AS ocupados FROM missoes m WHERE m.cancelada_em IS NULL AND ${x.ENTRE("m.dia")}) t GROUP BY funcao`,
    somas: [["Missões", "sum(missoes)", "n"], ["Lugares", "sum(vagas)", "n"], ["Lugares ocupados", "sum(ocupados)", "n"], ["Funções", "count(*)", "n"]],
    linha: (l) => ({ texto: x.nomeDaFuncao(l.funcao), apoio: `${l.ocupados.toLocaleString("pt-BR")} de ${x.contar(l.vagas, "lugar ocupado", "lugares ocupados")}`, valor: x.contar(l.missoes, "missão", "missões") }),
    colunas: [["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Missões", (l) => l.missoes], ["Lugares", (l) => l.vagas], ["Ocupados", (l) => l.ocupados]],
  },
  presenca: {
    nome: "Presença e faltas", filtros: ["funcao", "situacao", "busca"], situacoes: x.VEIO_OU_SAIU,
    base: () => `SELECT p.id, m.dia, m.inicio_em AS ordem, m.funcao, e.nome AS empresa, u.nome AS unidade, m.inicio_min, m.duracao_min, ${x.PESSOA} AS pessoa, ${x.PRESENCA} AS situacao, ${x.PESSOA} || ' ' || e.nome AS busca ${LIGA} JOIN participacoes p ON p.missao_id = m.id LEFT JOIN autonomos a ON a.conta_id = p.conta_id WHERE m.cancelada_em IS NULL AND ${x.COM_CULPA} AND ${x.ENTRE("m.dia")}`,
    somas: [["Compareceram", "count(*) FILTER (WHERE situacao = 'veio')", "n"], ["Faltas", "count(*) FILTER (WHERE situacao = 'faltou')", "n"], ["Cancelaram", "count(*) FILTER (WHERE situacao = 'cancelou')", "n"], ["Reservas", "count(*)", "n"]],
    linha: (l) => ({ texto: l.pessoa, apoio: x.juntar(l.empresa, x.nomeDaFuncao(l.funcao), x.horario(l)), selo: selo(x.VEIO_OU_SAIU, x.TOM_DA_PRESENCA, l) }),
    colunas: [["Data", (l) => l.dia], ["Pessoa", (l) => l.pessoa], ["Empresa", (l) => l.empresa], ["Unidade", (l) => l.unidade], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Horário", x.horario], ["Presença", (l) => nomeDe(x.VEIO_OU_SAIU, l.situacao)]],
  },
  autonomos: {
    nome: "Autônomos", filtros: ["situacao", "busca"], situacoes: CONTA,
    base: () => `SELECT c.id, ${x.LOCAL("c.criado_em")} AS dia, c.criado_em AS ordem, ${x.PESSOA} AS pessoa, ${x.PESSOA} AS busca, c.situacao, coalesce(t.missoes, 0) AS missoes, coalesce(t.faltas, 0) AS faltas, t.nota FROM contas c JOIN autonomos a ON a.conta_id = c.id
      LEFT JOIN (SELECT p.conta_id, count(*) FILTER (WHERE ${FEITA})::int AS missoes, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas, round(avg(nullif(p.nota_pessoa, 0)), 1) AS nota FROM participacoes p GROUP BY 1) t ON t.conta_id = c.id WHERE c.tipo = 'autonomo' AND ${x.ENTRE(x.LOCAL("c.criado_em"))}`,
    somas: [["Autônomos", "count(*)", "n"], ["Já trabalharam", "count(*) FILTER (WHERE missoes > 0)", "n"], ["Missões feitas", "sum(missoes)", "n"], ["Faltas", "sum(faltas)", "n"]],
    linha: (l) => ({ texto: l.pessoa, apoio: x.juntar(l.nota && `nota ${x.nota(l.nota)}`, l.faltas > 0 && x.contar(l.faltas, "falta", "faltas"), `entrou em ${x.data(l.dia)}`), valor: x.contar(l.missoes, "missão", "missões"), selo: l.situacao !== "ativa" && selo(CONTA, certo, l) }),
    colunas: [["Entrou em", (l) => l.dia], ["Pessoa", (l) => l.pessoa], ["Situação", (l) => nomeDe(CONTA, l.situacao)], ["Missões feitas", (l) => l.missoes], ["Faltas", (l) => l.faltas], ["Nota média", (l) => (l.nota ? x.nota(l.nota) : "")]],
  },
  empresas: {
    nome: "Empresas", filtros: ["situacao", "busca"], situacoes: EMPRESA,
    base: () => `SELECT e.id, ${x.LOCAL("e.criado_em")} AS dia, e.criado_em AS ordem, e.nome, e.cnpj, e.situacao, e.nome || ' ' || e.razao || ' ' || e.cnpj AS busca, (SELECT count(*) FROM unidades u WHERE u.empresa_id = e.id AND u.removida_em IS NULL)::int AS unidades, (SELECT count(*) FROM missoes m WHERE m.empresa_id = e.id AND m.cancelada_em IS NULL)::int AS missoes
      FROM empresas e WHERE ${x.ENTRE(x.LOCAL("e.criado_em"))}`,
    somas: [["Empresas", "count(*)", "n"], ["Ativas", "count(*) FILTER (WHERE situacao = 'ativa')", "n"], ["Unidades", "sum(unidades)", "n"], ["Missões publicadas", "sum(missoes)", "n"]],
    linha: (l) => ({ texto: l.nome, apoio: x.juntar(x.contar(l.unidades, "unidade", "unidades"), `entrou em ${x.data(l.dia)}`), valor: x.contar(l.missoes, "missão", "missões"), selo: l.situacao !== "ativa" && selo(EMPRESA, certo, l) }),
    colunas: [["Entrou em", (l) => l.dia], ["Empresa", (l) => l.nome], ["CNPJ", (l) => (l.cnpj ? verCnpj(l.cnpj) : "")], ["Situação", (l) => nomeDe(EMPRESA, l.situacao)], ["Unidades", (l) => l.unidades], ["Missões publicadas", (l) => l.missoes]],
  },
  avaliacoes: {
    nome: "Avaliações", filtros: ["situacao", "funcao", "busca"], situacoes: LADO,
    base: () => `${ESTRELAS("pessoa", "p.nota_pessoa", "p.nota_pessoa_texto", "e.nome", x.PESSOA)} UNION ALL ${ESTRELAS("loja", "p.nota_loja", "p.nota_loja_texto", x.PESSOA, "e.nome")}`,
    somas: [["Nota média", "round(avg(nota), 1)", "nota"], ["Avaliações", "count(*)", "n"], ["Com 5 estrelas", "count(*) FILTER (WHERE nota = 5)", "n"], ["Com 1 ou 2 estrelas", "count(*) FILTER (WHERE nota <= 2)", "n"]],
    linha: (l) => ({ texto: `${l.de} avaliou ${l.para}`, apoio: x.juntar(x.nomeDaFuncao(l.funcao), l.texto), valor: x.estrelas(l.nota) }),
    colunas: [["Data", (l) => l.dia], ["Quem avaliou", (l) => l.de], ["Quem recebeu", (l) => l.para], ["Função", (l) => x.nomeDaFuncao(l.funcao)], ["Estrelas", (l) => l.nota], ["Comentário", (l) => l.texto]],
  },
  suporte: {
    nome: "Pedidos de ajuda", filtros: ["situacao", "busca"], situacoes: PEDIDO,
    base: () => `SELECT d.id, ${x.LOCAL("d.criado_em")} AS dia, d.criado_em AS ordem, d.grupo, d.assunto, d.situacao, coalesce(nullif(a.nome, ''), e.nome, 'Conta sem nome') AS quem, coalesce(a.nome, '') || ' ' || coalesce(e.nome, '') || ' ' || d.assunto AS busca
      FROM pedidos d LEFT JOIN autonomos a ON a.conta_id = d.conta_id LEFT JOIN LATERAL (SELECT e.nome FROM gestores g JOIN empresas e ON e.id = g.empresa_id WHERE g.conta_id = d.conta_id ORDER BY g.removido_em NULLS FIRST LIMIT 1) e ON true WHERE ${x.ENTRE(x.LOCAL("d.criado_em"))}`,
    somas: [["Pedidos", "count(*)", "n"], ["Esperando resposta", "count(*) FILTER (WHERE situacao = 'enviado')", "n"], ["Em atendimento", "count(*) FILTER (WHERE situacao = 'atendimento')", "n"], ["Resolvidos", "count(*) FILTER (WHERE situacao IN ('respondido','encerrado'))", "n"]],
    linha: (l) => ({ texto: l.assunto, apoio: x.juntar(l.quem, GRUPO[l.grupo]), selo: selo(PEDIDO, certo, l) }),
    colunas: [["Data", (l) => l.dia], ["Quem pediu", (l) => l.quem], ["Tipo", (l) => GRUPO[l.grupo]], ["Assunto", (l) => l.assunto], ["Situação", (l) => nomeDe(PEDIDO, l.situacao)]],
  },
};
