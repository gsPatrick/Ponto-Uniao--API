/**
 * A mesma conta de horas.js, dentro do banco, para somar centenas de missões de uma vez.
 * Usa os apelidos `m` (missoes) e `p` (participacoes). Mudou lá, muda aqui: o teste compara as duas.
 */
import { FUNCOES } from "../config/funcoes.js";
import { regraSql } from "./regra-sql.js";

export const COMBINADO = "(m.duracao_min + CASE WHEN p.extra_estado = 'aceita' THEN p.extra_min ELSE 0 END)";
const REAL = `greatest(0, extract(epoch FROM least(p.saida_em, m.inicio_em + ${COMBINADO} * interval '1 minute') - greatest(p.entrada_em, m.inicio_em)) / 60)`;
// A da missão, e não a de hoje.
const TOLERANCIA = regraSql("TOLERANCIA_MIN", "m.regra_versao", "m.funcao");
const MINUTOS = `(CASE WHEN p.entrada_em IS NULL OR p.saida_em IS NULL OR ${REAL} >= ${COMBINADO} - ${TOLERANCIA} THEN ${COMBINADO} ELSE round(${REAL}) END)`;
export const centavosSql = (minutos) => `round(${minutos}::numeric * m.valor_hora_centavos / 60)::bigint`;
/** Quanto a pessoa ganhou: o valor acertado, o informado que está em análise ou o que o relógio registrou. */
export const GANHO = `(CASE WHEN p.situacao = 'analise' THEN ${centavosSql("coalesce((p.acerto->>'hours')::numeric * 60, m.duracao_min)")}
  WHEN p.valor_centavos IS NOT NULL THEN p.valor_centavos ELSE ${centavosSql(MINUTOS)} END)`;
export const COMBINADO_CENTAVOS = centavosSql(COMBINADO);
export const VAGA = centavosSql("m.duracao_min");
/** O mesmo valor com a taxa do Ponto União por cima: o que a empresa paga. Igual a comTaxa(), em taxa.js. */
export const comTaxaSql = (centavos) => `(${centavos} + round(${centavos}::numeric * m.taxa_pct::numeric / 100)::bigint)`;
export const FEITA = "p.situacao IN ('finalizada','analise')";
export const DENTRO = "p.situacao NOT IN ('saiu','perdeu')";

export const semAcento = (v) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Sem depender de extensão do banco. */
export const semAcentoSql = (campo) => `translate(lower(${campo}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`;
/** A equipe escreve os nomes: o formato só aceita letras, números e espaço, e a aspa é dobrada por garantia. */
export const nomesFuncoes = () => `(VALUES ${FUNCOES.map((f) => `('${f.id}','${semAcento(f.nome).replaceAll("'", "''")}')`).join(",")}) AS nomes(funcao, nome)`;
