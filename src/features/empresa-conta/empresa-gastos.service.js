import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { carregarRegras } from "../../models/RegraVersao.js";
import { centavosDe, minutosTrabalhados } from "../../utils/horas.js";
import { comTaxa, taxaDe } from "../../utils/taxa.js";
import { horaTexto } from "../../utils/tempo.js";

/** Aspas dobradas e nada que a planilha leia como fórmula. */
const celula = (v) => `"${String(v).replace(/^[=+@\t\r-]/, "'$&").replace(/"/g, '""')}"`;
const dinheiro = (centavos) => (centavos / 100).toFixed(2).replace(".", ",");
/** Igual a earned(): em análise, as horas informadas; fechada, o valor gravado; antes disso, a conta do registro. */
function centavos(l) {
  if (l.situacao === "analise") return Math.round((l.acerto?.hours ?? 0) * l.valor_hora_centavos);
  if (l.valor_centavos !== null) return l.valor_centavos;
  const data = (v) => v && new Date(v);
  return centavosDe(minutosTrabalhados({ inicioEm: data(l.inicio_em), duracaoMin: l.duracao_min, regraVersao: l.regra_versao }, { entradaEm: data(l.entrada_em), saidaEm: data(l.saida_em), extraMin: l.extra_min, extraEstado: l.extra_estado }), l.valor_hora_centavos);
}
/** Planilha: uma linha por pessoa que já trabalhou. Mesmas colunas de costSheet, em lib/company.js do front. */
export async function planilhaGastos({ empresaId, unidadeId }, mes) {
  const linhas = await sequelize.query(`SELECT m.dia, m.funcao, m.inicio_min, m.duracao_min, m.inicio_em, m.valor_hora_centavos, m.taxa_pct, m.regra_versao, u.nome AS unidade, coalesce(a.nome, 'Pessoa de uma missão antiga') AS pessoa,
      p.situacao, p.entrada_em, p.saida_em, p.valor_centavos, p.horas_ok_em, p.extra_min, p.extra_estado, p.acerto
    FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN unidades u ON u.id = m.unidade_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id
    WHERE m.empresa_id = :empresaId AND m.cancelada_em IS NULL AND p.situacao IN ('finalizada', 'analise') ${unidadeId ? "AND m.unidade_id = :unidadeId" : ""} ${mes ? "AND to_char(m.dia, 'YYYY-MM') = :mes" : ""}
    ORDER BY m.dia, m.inicio_min, m.id, p.criado_em`, { replacements: { empresaId, unidadeId, mes }, type: QueryTypes.SELECT });
  await carregarRegras(linhas.map((l) => l.regra_versao));
  const corpo = linhas.map((l) => [l.dia, l.unidade, funcao(l.funcao).nome, l.pessoa, `${horaTexto(l.inicio_min)} às ${horaTexto(l.inicio_min + l.duracao_min)}`, ...[centavos(l), taxaDe(centavos(l), l.taxa_pct), comTaxa(centavos(l), l.taxa_pct)].map(dinheiro), l.horas_ok_em ? "Sim" : "Não"].map(celula).join(";"));
  return `\ufeff${["Data;Unidade;Função;Pessoa;Horário;Pessoa recebe;Taxa do Ponto União;Total;Horas confirmadas", ...corpo].join("\r\n")}`;
}
