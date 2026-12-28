/**
 * `camiseta_em`, em `autonomos`: quando a pessoa recebeu a camiseta, pela marca da equipe. Fica aqui, e não no pedido, porque o pedido sai do lugar quando ela pede outra.
 * Quem já tinha recebido, no pedido de agora ou em um que já saiu do lugar, começa marcado.
 * O texto da última etapa e o do aviso diziam "Use quando quiser.". O que a equipe já trocou continua valendo.
 */
import { trocarNoInicial, voltarNoInicial } from "../src/utils/conteudo-inicial.js";

const TROCA = [["Use quando quiser.", "Leve quando for trabalhar."]], CHAVES = ["camiseta", "avisos"];
export async function up(sql) {
  await sql("ALTER TABLE autonomos ADD COLUMN camiseta_em timestamptz");
  await sql(`UPDATE autonomos a SET camiseta_em = x.em FROM (
    SELECT conta_id, min(em) AS em FROM (
      SELECT conta_id, atualizado_em AS em FROM camisetas WHERE estado = 'entregue'
      UNION ALL SELECT alvo::uuid, em FROM auditoria WHERE acao = 'camiseta.concluida' AND alvo ~ '^[0-9a-f-]{36}$'
    ) t GROUP BY conta_id) x WHERE x.conta_id = a.conta_id`);
  for (const chave of CHAVES) await trocarNoInicial(sql, chave, TROCA, "A camiseta passou a ser obrigatória");
}
export async function down(sql) {
  for (const chave of CHAVES) await voltarNoInicial(sql, chave, TROCA);
  await sql("ALTER TABLE autonomos DROP COLUMN camiseta_em");
}
