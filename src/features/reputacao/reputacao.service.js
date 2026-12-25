import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { resumoDasNotas } from "../avaliacoes/avaliacoes-listar.service.js";
import { naJanelaSql, semChoqueSql } from "../missoes/janela.service.js";
import { fichaDe } from "../missoes/requisitos.service.js";
import { contagens } from "./numeros.service.js";
import { conquistasEspeciais, funcoesLivres, pontuacao } from "./pontuacao.service.js";
import { EVENTOS } from "./reputacao.constants.js";

const consultar = (sql, bind) => sequelize.query(sql, { bind, type: QueryTypes.SELECT });
/** Vagas que esta pessoa vê, somadas por função e por conquista pedida. */
export const vagasAbertas = (contaId) => consultar(`SELECT m.funcao, m.exige->>'seal' AS seal, count(*)::int AS n FROM missoes m JOIN empresas e ON e.id = m.empresa_id
  WHERE m.cancelada_em IS NULL AND m.inicio_em > $agora AND e.situacao <> 'desativada' AND ${naJanelaSql("$agora")} AND ${semChoqueSql("$contaId")}
    AND m.vagas > (SELECT count(*) FROM participacoes p WHERE p.missao_id = m.id AND p.situacao NOT IN ('saiu', 'perdeu'))
    AND NOT EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = m.id AND p.conta_id = $contaId AND p.situacao NOT IN ('saiu', 'perdeu'))
    AND NOT EXISTS (SELECT 1 FROM relacoes r WHERE r.conta_id = $contaId AND r.empresa_id = m.empresa_id AND r.tipo IN ('bloqueado', 'escondida'))
  GROUP BY 1, 2`, { contaId, agora: agora() });

const eventos = (contaId, situacao) => consultar(`SELECT m.funcao AS role, e.nome AS place, m.dia AS date, p.atualizado_em AS quando
  FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id
  WHERE p.conta_id = $contaId AND p.situacao = $situacao ORDER BY m.inicio_em DESC LIMIT ${EVENTOS}`, { contaId, situacao });

const semQuando = ({ quando, ...e }) => e;
/** O `cancels` do front: o que a própria pessoa cancelou. */
export const cancelamentosDe = async (contaId) => (await eventos(contaId, "saiu")).map((e) => ({ ...semQuando(e), on: diaEm(new Date(e.quando)) }));
export async function verReputacao(contaId) {
  const [ficha, numeros, resumo, vagas, faltas, saidas] = await Promise.all([
    fichaDe(contaId), contagens(contaId), resumoDasNotas({ contaId }), vagasAbertas(contaId), eventos(contaId, "falta"), cancelamentosDe(contaId),
  ]);
  return {
    rating: ficha.nota, done: ficha.feitas, avaliacoes: resumo.total, distribuicao: resumo.distribuicao,
    score: pontuacao(ficha), seals: conquistasEspeciais(ficha, vagas), funcoesLivres: funcoesLivres(ficha),
    presenca: { rate: ficha.presenca, isNew: ficha.presenca === null, faltas: ficha.faltas, cancelamentos: numeros.cancelamentos },
    absences: faltas.map(semQuando), cancels: saidas,
  };
}
