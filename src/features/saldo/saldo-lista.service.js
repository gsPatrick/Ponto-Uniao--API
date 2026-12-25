/** Saldo por unidade e o extrato do que entrou e saiu (mapa, 4.7). */
import { partesCsv, partesDe } from "./saldo-partes.service.js";
import { recargas } from "../pagamentos/cobrar.service.js";
import { FORMA } from "../faturas/faturas.constants.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { nomesUnidades } from "../faturas/faturas-papel.service.js";
import { noAlcance } from "../../middlewares/perfil.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { planilha, Valor } from "../../utils/planilha.js";
import { momentoEm } from "../../utils/tempo.js";

const UNIDADE = (g) => (g.unidadeId ? "AND u.id = :unidadeId" : "");
const valoresDe = (g, extra) => ({ empresaId: g.empresaId, unidadeId: g.unidadeId, ...extra });

/** Unidade sem saldo entra com zero; a removida só aparece se sobrou dinheiro nela. */
export async function saldos(gestor) {
  const linhas = await consulta(`SELECT u.id, u.nome, u.fuso, u.removida_em IS NOT NULL AS removida, coalesce(sum(v.centavos), 0)::bigint AS saldo, max(v.em) FILTER (WHERE v.tipo = 'recarga') AS ultima
    FROM unidades u LEFT JOIN movimentos v ON v.unidade_id = u.id WHERE u.empresa_id = :empresaId ${UNIDADE(gestor)} GROUP BY u.id
    HAVING u.removida_em IS NULL OR coalesce(sum(v.centavos), 0) <> 0 ORDER BY u.removida_em IS NOT NULL, u.criado_em, u.nome`, valoresDe(gestor));
  return linhas.map((l) => ({ id: l.id, name: l.nome, gone: l.removida, value: reais(l.saldo), ...(l.ultima && { last: momentoEm(new Date(l.ultima), l.fuso) }) }));
}
export async function movimentos(gestor, { unidade, tipo, limite = null, cursor = 0 }) {
  if (unidade) noAlcance(gestor, unidade);
  const linhas = await consulta(`SELECT v.*, u.fuso, count(*) OVER () AS total FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE u.empresa_id = :empresaId ${UNIDADE(gestor)}
    ${unidade ? "AND u.id = :unidade" : ""} ${tipo ? "AND v.tipo = :tipo" : ""} ORDER BY v.em DESC, v.id ${limite ? "LIMIT :limite OFFSET :cursor" : ""}`, valoresDe(gestor, { unidade, tipo, limite, cursor }));
  const partes = await partesDe(linhas);
  const itens = linhas.map((v) => ({ id: v.id, unit: v.unidade_id, kind: v.tipo, value: reais(v.centavos), by: v.por, at: momentoEm(new Date(v.em), v.fuso), text: v.texto, ...(v.detalhe && { detail: v.detalhe }), ...(v.missao_id && { mission: v.missao_id }), ...partes.get(v.id) }));
  return emPartes(itens, linhas[0]?.total ?? 0, { limite: limite ?? itens.length, cursor });
}
export async function verSaldo(gestor, q) {
  const [units, moves, abertas] = await Promise.all([saldos(gestor), movimentos(gestor, q), recargas(gestor)]);
  return { ...moves, recargas: abertas, wallet: Object.fromEntries(units.map((u) => [u.id, u.value])), units, soma: Math.round(units.reduce((t, u) => t + u.value * 100, 0)) / 100 };
}
const nome = (v) => (v.kind === "recarga" && Object.values(FORMA).includes(v.text) ? `Recarga por ${v.text === FORMA.pix ? v.text : v.text.toLowerCase()}` : v.kind === "estorno" ? `Estorno: ${v.text.toLowerCase()}` : v.text);
export async function saldoCsv(gestor, q) {
  const [{ itens }, nomes] = await Promise.all([movimentos(gestor, q), nomesUnidades(gestor.empresaId)]);
  return planilha("Data;Unidade;Movimento;Quem fez;Pessoas;Taxa do Ponto União;Valor", itens.map((v) => [v.at.replace("T", " "), nomes.get(v.unit), nome(v), v.by || "Automático", ...partesCsv(v), new Valor(paraCentavos(v.value))]));
}
