/**
 * A conta que fecha: o que havia no começo + entrou - saiu = o que há no fim. Cada valor é somado à parte, em centavos.
 * Só conhece o que passou pelo sistema: tarifa do banco e retirada do dono ficam fora.
 * Pix que voltou deixa de contar como saída, desde o dia em que foi feito.
 */
import { reais } from "../../utils/horas.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";

const LOCAL = (campo) => `(${campo} AT TIME ZONE 'America/Sao_Paulo')::date`;
/** O saldo que a equipe põe direto tem a chave `equipe:`; o das recargas já entra pela cobrança, com o que chegou de verdade. Correção é dinheiro que não tinha entrado. */
const LINHAS = `SELECT ${LOCAL("paga_em")} AS dia, CASE WHEN fatura_id IS NULL THEN 'recargas' ELSE 'faturas' END AS nome, coalesce(recebido_centavos, centavos) AS centavos FROM cobrancas WHERE situacao = 'paga'
  UNION ALL SELECT ${LOCAL("em")}, CASE tipo WHEN 'recarga' THEN 'adicionado' WHEN 'ajuste' THEN 'correcoes' ELSE 'empresas' END, CASE tipo WHEN 'devolucao' THEN -centavos ELSE centavos END FROM movimentos WHERE tipo IN ('ajuste','devolucao') OR (tipo = 'recarga' AND chave LIKE 'equipe:%')
  UNION ALL SELECT ${LOCAL("pago_em")}, 'pix', centavos FROM repasses WHERE situacao = 'pago'`;
const ENTRA = ["recargas", "faturas", "adicionado", "correcoes"], SAI = ["pix", "empresas"];
const somar = (l, nomes) => nomes.reduce((t, n) => t + (l[n] ?? 0), 0);
export async function contaDoPeriodo({ de, ate }) {
  const linhas = await consulta(`SELECT nome, coalesce(sum(centavos) FILTER (WHERE dia < :de), 0)::bigint AS antes, coalesce(sum(centavos) FILTER (WHERE dia BETWEEN :de AND :ate), 0)::bigint AS durante FROM (${LINHAS}) l WHERE dia <= :ate GROUP BY nome`, { de, ate });
  const [antes, durante] = ["antes", "durante"].map((c) => Object.fromEntries(linhas.map((l) => [l.nome, l[c]])));
  const comeco = somar(antes, ENTRA) - somar(antes, SAI), entrou = somar(durante, ENTRA), saiu = somar(durante, SAI);
  const partes = (nomes) => Object.fromEntries(nomes.map((n) => [n, reais(durante[n] ?? 0)]));
  return { comeco: reais(comeco), entrou: { total: reais(entrou), ...partes(ENTRA) }, saiu: { total: reais(saiu), ...partes(SAI) }, fim: reais(comeco + entrou - saiu) };
}
