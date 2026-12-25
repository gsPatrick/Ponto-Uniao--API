/** Avaliações contestadas pelos dois lados. Quem decide é a feature de avaliações; aqui é só a fila. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { emPartes } from "../../utils/paginar.js";

export async function listarNotas({ limite, cursor }) {
  const consultar = (sql) => sequelize.query(sql, { replacements: { limite, cursor }, type: QueryTypes.SELECT });
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT c.id, c.empresa_id IS NOT NULL AS da_loja, c.motivo, c.texto, c.criado_em, p.nota_pessoa, p.nota_pessoa_texto, p.nota_loja, p.nota_loja_texto, m.funcao, m.dia, e.nome AS loja, coalesce(a.nome, '') AS pessoa
      FROM contestacoes c JOIN participacoes p ON p.id = c.participacao_id JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id
      WHERE c.tipo = 'nota' AND c.situacao = 'analise' ORDER BY c.criado_em, c.id LIMIT :limite OFFSET :cursor`),
    consultar("SELECT count(*)::int AS total FROM contestacoes WHERE tipo = 'nota' AND situacao = 'analise'"),
  ]);
  return emPartes(linhas.map((l) => ({
    id: l.id, quem: l.da_loja ? "loja" : "pessoa", motivo: l.motivo, texto: l.texto, em: l.criado_em, pessoa: l.pessoa, loja: l.loja, role: l.funcao, name: funcao(l.funcao).nome, date: l.dia,
    nota: l.da_loja ? { stars: l.nota_loja, text: l.nota_loja_texto } : { stars: l.nota_pessoa, text: l.nota_pessoa_texto },
  })), total, { limite, cursor });
}
