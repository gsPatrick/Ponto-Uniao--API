/** Avaliações contestadas pelos dois lados. Quem decide é a feature de avaliações; aqui é só a fila. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { emPartes } from "../../utils/paginar.js";

/** Média e quantidade de notas de cada pessoa ou empresa, como a tela dela mostra. Nota 0 é "agora não". */
async function mediasDe(lado, ids) {
  const [nota, dono] = lado === "loja" ? ["p.nota_loja", "m.empresa_id"] : ["p.nota_pessoa", "p.conta_id"];
  const linhas = ids.length ? await sequelize.query(`SELECT ${dono} AS id, sum(${nota})::int AS soma, count(*)::int AS n FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE ${dono} IN (:ids) AND ${nota} > 0 GROUP BY 1`, { replacements: { ids: [...new Set(ids)] }, type: QueryTypes.SELECT }) : [];
  return new Map(linhas.map((l) => [l.id, l]));
}
const uma = (soma, n) => (n ? Math.round((soma / n) * 10) / 10 : 0);
/** `semEsta`: como fica se a equipe retirar a nota. */
const mediaDe = ({ soma, n } = { soma: 0, n: 0 }, estrelas) => ({ nota: uma(soma, n), quantas: n, semEsta: estrelas ? { nota: uma(soma - estrelas, n - 1), quantas: n - 1 } : { nota: uma(soma, n), quantas: n } });
export async function listarNotas({ limite, cursor }) {
  const consultar = (sql) => sequelize.query(sql, { replacements: { limite, cursor }, type: QueryTypes.SELECT });
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT c.id, c.empresa_id IS NOT NULL AS da_loja, c.motivo, c.texto, c.criado_em, p.conta_id, m.empresa_id, p.nota_pessoa, p.nota_pessoa_texto, p.nota_loja, p.nota_loja_texto, m.funcao, m.dia, e.nome AS loja, coalesce(a.nome, '') AS pessoa
      FROM contestacoes c JOIN participacoes p ON p.id = c.participacao_id JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id
      WHERE c.tipo = 'nota' AND c.situacao = 'analise' ORDER BY c.criado_em, c.id LIMIT :limite OFFSET :cursor`),
    consultar("SELECT count(*)::int AS total FROM contestacoes WHERE tipo = 'nota' AND situacao = 'analise'"),
  ]);
  const [lojas, pessoas] = await Promise.all([mediasDe("loja", linhas.filter((l) => l.da_loja).map((l) => l.empresa_id)), mediasDe("pessoa", linhas.filter((l) => !l.da_loja).map((l) => l.conta_id))]);
  return emPartes(linhas.map((l) => ({
    id: l.id, quem: l.da_loja ? "loja" : "pessoa", motivo: l.motivo, texto: l.texto, em: l.criado_em, pessoa: l.pessoa, loja: l.loja, role: l.funcao, name: funcao(l.funcao).nome, date: l.dia,
    nota: l.da_loja ? { stars: l.nota_loja, text: l.nota_loja_texto } : { stars: l.nota_pessoa, text: l.nota_pessoa_texto },
    media: l.da_loja ? mediaDe(lojas.get(l.empresa_id), l.nota_loja) : mediaDe(pessoas.get(l.conta_id), l.nota_pessoa),
  })), total, { limite, cursor });
}
