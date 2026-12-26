/** O que a equipe fez: quem, quando, de onde e em quem. Só ações de contas da equipe, da mais nova à mais velha. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";

/** Grupo da tela: o começo do nome da ação. "pix." pega pix.ver-chave, pix.trocar.equipe... */
export const GRUPOS = Object.freeze({
  dinheiro: ["pix.", "recarga.", "saldo.", "retido.", "contestacao.", "fatura.", "gateway.", "ganho."], cadastros: ["cadastro."], contas: ["conta.", "revisao.", "empresa.", "acesso.", "equipe."],
  documentos: ["documento.", "carteira.", "arquivo."], suspeitas: ["alerta."], missoes: ["missao.", "caso.", "horas.", "negada.", "suspensao.", "falta.", "reserva.", "nota."],
  turmas: ["turma."], pedidos: ["pedido.", "anexo.", "camiseta.", "dica."], comunidade: ["comunidade."], regras: ["regras.", "conteudo."],
});
const DIA = "(a.em AT TIME ZONE 'America/Sao_Paulo')::date";
/** De quem se fala: a pessoa ou a empresa pelo próprio id, pelo detalhe, ou pelo Pix, recarga, missão, caso, pedido ou turma do alvo. */
const UID = (campo) => `CASE WHEN ${campo} ~ '^[0-9a-f-]{36}$' THEN (${campo})::uuid END`;
const NOME = `coalesce((SELECT nome FROM autonomos WHERE conta_id = coalesce(l.pessoa, l.uid)), (SELECT nome FROM empresas WHERE id = coalesce(l.empresa, l.uid)), (SELECT e.nome FROM gestores g JOIN empresas e ON e.id = g.empresa_id WHERE g.conta_id = l.uid LIMIT 1),
  (SELECT n.nome FROM repasses r JOIN autonomos n ON n.conta_id = r.conta_id WHERE r.id = l.uid), (SELECT e.nome FROM cobrancas x JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid), (SELECT e.nome FROM faturas x JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid),
  (SELECT n.nome FROM participacoes x JOIN autonomos n ON n.conta_id = x.conta_id WHERE x.id = l.uid), (SELECT e.nome FROM missoes x JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid), (SELECT coalesce(n.nome, g.nome) FROM pedidos x LEFT JOIN autonomos n ON n.conta_id = x.conta_id LEFT JOIN gestores g ON g.conta_id = x.conta_id WHERE x.id = l.uid LIMIT 1),
  (SELECT nome FROM turmas WHERE id = l.uid), '')`;
export async function registro({ grupo, alvo, quem, de, ate, busca, limite, cursor }) {
  const valores = { alvo, quem, de, ate, limite, cursor };
  const onde = ["a.conta_id IN (SELECT id FROM contas WHERE tipo = 'equipe')", alvo && "(a.alvo = :alvo OR a.detalhe->>'conta' = :alvo OR a.detalhe->>'empresa' = :alvo)", quem && "a.conta_id = :quem", de && `${DIA} >= :de`, ate && `${DIA} <= :ate`,
    grupo && `(${GRUPOS[grupo].map((p) => `a.acao LIKE '${p}%'`).join(" OR ")})`].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); onde.push(`(${semAcentoSql("a.acao")} LIKE :p${i} OR ${semAcentoSql("a.detalhe::text")} LIKE :p${i} OR EXISTS (SELECT 1 FROM autonomos n WHERE n.conta_id::text = a.alvo AND ${semAcentoSql("n.nome")} LIKE :p${i}) OR EXISTS (SELECT 1 FROM empresas n WHERE n.id::text = a.alvo AND ${semAcentoSql("n.nome")} LIKE :p${i}))`); });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT }), DE = `FROM auditoria a WHERE ${onde.join(" AND ")}`;
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT l.*, c.email, ${NOME} AS nome FROM (SELECT a.*, ${UID("a.alvo")} AS uid, ${UID("coalesce(a.detalhe->>'pessoa', a.detalhe->>'conta')")} AS pessoa, ${UID("a.detalhe->>'empresa'")} AS empresa ${DE} ORDER BY a.id DESC LIMIT :limite OFFSET :cursor) l JOIN contas c ON c.id = l.conta_id ORDER BY l.id DESC`),
    consultar(`SELECT count(*)::int AS total ${DE}`),
  ]);
  return emPartes(linhas.map((l) => ({ id: String(l.id), acao: l.acao, quem: { id: l.conta_id, email: l.email }, alvo: l.alvo, nome: l.nome, detalhe: l.detalhe, ip: l.ip, em: l.em })), total, { limite, cursor });
}
