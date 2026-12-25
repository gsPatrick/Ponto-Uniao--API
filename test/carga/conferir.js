/** O que nunca pode acontecer, conferido no banco inteiro depois de cada cenário. Lista vazia é o certo. */
const REGRAS = {
  "missão com mais gente do que lugares": "SELECT m.id FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND p.situacao NOT IN ('saiu', 'perdeu') GROUP BY m.id HAVING count(*) > m.vagas",
  "a mesma pessoa duas vezes na missão": "SELECT missao_id FROM participacoes WHERE situacao NOT IN ('saiu', 'perdeu') GROUP BY missao_id, conta_id HAVING count(*) > 1",
  "pessoa em duas missões no mesmo horário": "SELECT a.id FROM participacoes a JOIN missoes ma ON ma.id = a.missao_id JOIN participacoes b ON b.conta_id = a.conta_id AND b.id > a.id JOIN missoes mb ON mb.id = b.missao_id WHERE a.situacao IN ('reservada', 'confirmada') AND b.situacao IN ('reservada', 'confirmada') AND ma.inicio_em < mb.fim_em AND mb.inicio_em < ma.fim_em",
  "turma com mais gente do que lugares": "SELECT t.id FROM turmas t JOIN turma_inscricoes i ON i.turma_id = t.id AND i.situacao <> 'cancelada' GROUP BY t.id HAVING count(*) > t.lugares",
  "unidade com saldo negativo": "SELECT unidade_id FROM movimentos GROUP BY unidade_id HAVING sum(centavos) < 0",
  "Pix que não bate com os ganhos dele": "SELECT r.id FROM repasses r JOIN ganhos g ON g.repasse_id = r.id GROUP BY r.id HAVING sum(g.centavos) <> r.centavos + r.taxa_centavos",
  "Pix sem ganho nenhum": "SELECT r.id FROM repasses r WHERE NOT EXISTS (SELECT 1 FROM ganhos g WHERE g.repasse_id = r.id)",
};
export async function conferir(c) {
  const achados = [];
  for (const [nome, sql] of Object.entries(REGRAS)) { const { rowCount } = await c.query(sql); if (rowCount) achados.push(`${nome}: ${rowCount}`); }
  return achados;
}
