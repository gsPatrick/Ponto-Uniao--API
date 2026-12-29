/** A meta mudou: quem já tinha chegado à antiga fica com a conquista. Roda dentro da publicação das regras. */
import { metas } from "../../config/conteudo/metas.js";
import { sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";

/** De onde vem cada conta. As mesmas de `fichaDe`, `contagens` e `listarConquistas`, para todas as pessoas de uma vez. */
const DE_ONDE = {
  feitas: "SELECT conta_id, count(*) AS n FROM participacoes WHERE situacao = 'finalizada' GROUP BY 1",
  funcoesFeitas: "SELECT p.conta_id, count(DISTINCT m.funcao) AS n FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.situacao = 'finalizada' GROUP BY 1",
  cincoEstrelas: "SELECT conta_id, count(*) AS n FROM participacoes WHERE nota_pessoa = 5 GROUP BY 1",
  nota: "SELECT conta_id, round(avg(nota_pessoa), 1) AS n FROM participacoes WHERE nota_pessoa IS NOT NULL GROUP BY 1",
  pixRecebidos: "SELECT conta_id, count(*) AS n FROM repasses WHERE situacao = 'pago' GROUP BY 1",
  cursos: "SELECT conta_id, count(*) AS n FROM cursos_feitos WHERE origem IN ('curso', 'turma', 'equipe') GROUP BY 1",
};
export async function guardarGanhas(antes, depois, versao, transaction) {
  // O número que decide: na conquista da nota, `max` é 1 (sim ou não) e a meta é a nota.
  const alvo = (r) => new Map(metas(r, 0).filter((m) => m.meta).map((m) => [m.meta, { conta: m.conta, meta: m.conta === "nota" ? r.META_NOTA : m.max }]));
  const novas = alvo(depois);
  for (const [conquista, { conta, meta }] of alvo(antes)) {
    if (novas.get(conquista).meta <= meta) continue;
    await sequelize.query(`INSERT INTO conquistas_ganhas (conta_id, conquista, regra_versao, em) SELECT x.conta_id, $conquista, $versao, $em FROM (${DE_ONDE[conta]}) x JOIN contas c ON c.id = x.conta_id AND c.excluida_em IS NULL WHERE x.n >= $meta ON CONFLICT DO NOTHING`, { bind: { conquista, versao, em: agora(), meta }, transaction });
  }
}
