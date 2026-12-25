/** O que já passou, do mais novo ao mais antigo: encerradas, em análise e já pagas. */
import { QueryTypes } from "sequelize";
import { Missao, sequelize } from "../../models/index.js";
import { ehId, ehNumero, fazerCursor, lerCursor } from "../../utils/cursor-chaves.js";
import { agora } from "../../utils/relogio.js";
import { COM_GENTE } from "../participacao/participacao.service.js";
import { verMissao } from "../missoes/lista-autonomo.service.js";

const MINHAS = `FROM participacoes p JOIN missoes m ON m.id = p.missao_id
  LEFT JOIN ganhos g ON g.participacao_id = p.id AND g.volta_de IS NULL LEFT JOIN repasses r ON r.id = g.repasse_id AND r.situacao = 'pago'
  WHERE p.conta_id = $contaId AND p.situacao NOT IN ('saiu','perdeu')
    AND (m.cancelada_em IS NOT NULL OR m.fim_em <= $agora OR p.situacao IN ('finalizada','falta','barrada','analise'))`;
const INICIO = "extract(epoch FROM m.inicio_em)::float8";

export async function verHistorico({ conta, autonomo }, { limite, cursor, pagas }) {
  const chaves = lerCursor(cursor, "historico", [ehNumero, ehId]);
  const filtro = pagas === undefined ? "" : `AND r.id IS ${pagas ? "NOT NULL" : "NULL"}`;
  const bind = { contaId: conta.id, agora: agora() };
  const [linhas, [{ total }]] = await Promise.all([
    sequelize.query(`SELECT m.id, ${INICIO} AS inicio, r.dia::text AS pago ${MINHAS} ${filtro} ${chaves ? `AND (${INICIO}, m.id) < ($c1::float8, $c2::uuid)` : ""}
      ORDER BY m.inicio_em DESC, m.id DESC LIMIT $limite`, { bind: { ...bind, limite: limite + 1, ...(chaves && { c1: chaves[0], c2: chaves[1] }) }, type: QueryTypes.SELECT }),
    sequelize.query(`SELECT count(*)::int AS total ${MINHAS} ${filtro}`, { bind, type: QueryTypes.SELECT }),
  ]);
  const ultima = linhas.length > limite && linhas.pop() && linhas.at(-1);
  const missoes = new Map(linhas.length ? (await Missao.findAll({ where: { id: linhas.map((l) => l.id) }, include: COM_GENTE })).map((m) => [m.id, m]) : []);
  return {
    itens: linhas.map((l) => ({ ...verMissao(missoes.get(l.id), autonomo), paidOn: l.pago })),
    proximo: ultima ? fazerCursor("historico", [ultima.inicio, ultima.id]) : null, total,
  };
}
