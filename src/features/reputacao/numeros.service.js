/** Contas prontas no banco: a lista de missões que chega à tela não é completa. */
import { QueryTypes } from "sequelize";
import { metas } from "../../config/conteudo/metas.js";
import { regra } from "../../config/regras.js";
import { sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { fichaDe } from "../missoes/requisitos.service.js";
import { pontuacao } from "./pontuacao.service.js";

export async function contagens(contaId, transaction) {
  const [c] = await sequelize.query(`SELECT p.*, r.*, g.metas FROM
    (SELECT count(*) FILTER (WHERE x.nota_pessoa > 0)::int AS avaliacoes, count(*) FILTER (WHERE x.nota_pessoa = 5)::int AS "cincoEstrelas",
      count(DISTINCT m.funcao) FILTER (WHERE x.situacao = 'finalizada')::int AS "funcoesFeitas", count(*) FILTER (WHERE x.situacao = 'saiu')::int AS cancelamentos
      FROM participacoes x JOIN missoes m ON m.id = x.missao_id WHERE x.conta_id = $contaId) p,
    (SELECT count(*)::int AS "pixRecebidos", coalesce(sum(centavos), 0)::bigint AS recebido FROM repasses WHERE conta_id = $contaId AND situacao = 'pago') r,
    (SELECT coalesce(array_agg(conquista), '{}') AS metas FROM conquistas_ganhas WHERE conta_id = $contaId) g`, { bind: { contaId }, type: QueryTypes.SELECT, transaction });
  return c;
}
/** O bloco `numeros` de GET /v1/autonomo/base. `lida` é a ficha, ou a promessa dela, de quem já a pediu. */
export async function numerosAutonomo(contaId, transaction, lida) {
  // Em sequência quando há transação: ela usa uma conexão só.
  const ficha = await (lida ?? fichaDe(contaId, transaction));
  const c = await contagens(contaId, transaction);
  return {
    avaliacoes: c.avaliacoes, cincoEstrelas: c.cincoEstrelas, funcoesFeitas: c.funcoesFeitas, pixRecebidos: c.pixRecebidos, totalRecebido: reais(c.recebido),
    faltas: ficha.faltas, cancelamentos: c.cancelamentos, pontuacao: pontuacao(ficha), seals: ficha.conquistas,
    // As que a pessoa já tinha quando a meta subiu: não se perdem. Vão com o nome de agora, que é como a tela as conhece.
    ganhas: metas(regra, 0).filter((m) => c.metas.includes(m.meta)).map((m) => m.name),
  };
}
