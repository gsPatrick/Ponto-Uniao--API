/** Os casos que a equipe já decidiu, do mais novo ao mais antigo. Saem da auditoria: ela guarda quem, quando e o motivo de cada decisão. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { sequelize } from "../../models/index.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";

/** As mesmas do índice auditoria_decisoes. */
export const DECISOES = {
  horas: ["horas.pessoa", "horas.loja", "horas.outro"], negadas: ["negada.certa", "negada.falta"], suspensoes: ["suspensao.aceitar", "suspensao.negar"], faltas: ["falta.desfazer.equipe"],
};
const TODAS = Object.values(DECISOES).flat(), tipoDe = Object.fromEntries(Object.entries(DECISOES).flatMap(([tipo, acoes]) => acoes.map((a) => [a, tipo])));
const DIA = "(d.em AT TIME ZONE 'America/Sao_Paulo')::date";
/** O alvo da auditoria é o caso: a participação. */
const DE = `FROM (SELECT x.*, CASE WHEN x.alvo ~ '^[0-9a-f-]{36}$' THEN x.alvo::uuid END AS caso FROM auditoria x WHERE x.acao IN (${TODAS.map((a) => `'${a}'`).join(",")})) d
  JOIN participacoes p ON p.id = d.caso JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id JOIN autonomos a ON a.conta_id = p.conta_id LEFT JOIN contas c ON c.id = d.conta_id`;
/** O que cada lado disse, para reler depois. A justificativa sai da auditoria: na suspensão ela já foi limpa. */
const casoDe = (l) => ({ horas: l.acerto, negadas: l.negada, suspensoes: l.detalhe.justificativa ?? null }[tipoDe[l.acao]] ?? null);
/** `from` e `to` do horário que valeu. */
function horasQueValeram({ detalhe: d, acerto: a }) {
  const lado = { outro: a?.decisao, loja: a?.offer && { from: a.from, ...a.offer }, pessoa: a }[d.decisao];
  return { from: lado?.from ?? "", to: lado?.to ?? "", hours: (d.minutos ?? 0) / 60 };
}
export async function listarDecididos({ tipo, conta, empresa, de, ate, busca, limite, cursor }) {
  const valores = { acoes: tipo ? DECISOES[tipo] : TODAS, conta, empresa, de, ate, limite, cursor };
  const onde = ["d.acao IN (:acoes)", conta && "p.conta_id = :conta", empresa && "m.empresa_id = :empresa", de && `${DIA} >= :de`, ate && `${DIA} <= :ate`].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); onde.push(`${semAcentoSql("a.nome || ' ' || e.nome || ' ' || u.nome")} LIKE :p${i}`); });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT }), ONDE = `${DE} WHERE ${onde.join(" AND ")}`;
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT p.acerto, p.negada, m.valor_hora_centavos, m.taxa_pct, d.id, d.acao, d.em, d.detalhe, d.conta_id AS por, c.email, p.id AS participacao, p.conta_id, a.nome, e.nome AS empresa, u.nome AS unidade, m.id AS missao, m.funcao, m.dia::text AS dia, m.inicio_min, m.duracao_min ${ONDE} ORDER BY d.id DESC LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${ONDE}`),
  ]);
  const fotos = await fotosParaEquipe(linhas.map((l) => l.conta_id));
  return emPartes(linhas.map((l) => ({
    foto: fotos.get(l.conta_id) ?? "", caso: casoDe(l), ...(tipoDe[l.acao] === "horas" && { horas: horasQueValeram(l) }),
    id: String(l.id), tipo: tipoDe[l.acao], decisao: l.detalhe.decisao ?? "desfeita", motivo: l.detalhe.motivo ?? "", decididoEm: l.em, por: { id: l.por, email: l.email ?? "" },
    ...(l.detalhe.minutos !== undefined && { hours: l.detalhe.minutos / 60, valor: reais(l.detalhe.centavos ?? 0) }),
    participacao: l.participacao, person: { id: l.conta_id, name: l.nome }, place: l.empresa, unit: l.unidade,
    mission: { id: l.missao, role: l.funcao, name: funcao(l.funcao)?.nome ?? l.funcao, date: l.dia, start: l.inicio_min / 60, hours: l.duracao_min / 60, rate: reais(l.valor_hora_centavos), taxa: l.taxa_pct ?? 0 },
  })), total, { limite, cursor });
}
