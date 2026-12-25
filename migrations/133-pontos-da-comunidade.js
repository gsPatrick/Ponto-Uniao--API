/**
 * A reação da Comunidade vira ponto: um por pessoa em cada publicação ou comentário, nunca no que é dela.
 * Cada reação de antes vira um ponto. `em` e `visto_em` contam o que chegou desde a última visita: o que já existia não conta como novo.
 * `mostra.pontos` começa ligado, e a pessoa pode esconder. Entra o aviso `comunidade-pontos`, e sai a lista `reacoes` da chave `comunidade`.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const AVISO = { "comunidade-pontos": { titulo: "{onde} recebeu {pontos}", texto: "São pontos da Comunidade. Eles não mudam a sua Pontuação.", sino: true } };
const inicial = async (sql, chave) => (await sql(`SELECT valor FROM conteudos_versoes WHERE chave = '${chave}' AND inicial ORDER BY versao DESC LIMIT 1`))[0][0].valor;
export async function up(sql) {
  await sql("ALTER TABLE comunidade_reacoes RENAME TO comunidade_pontos");
  await sql("ALTER INDEX comunidade_reacoes_conta RENAME TO comunidade_pontos_conta");
  await sql("DELETE FROM comunidade_pontos r USING comunidade_itens i WHERE i.id = r.item_id AND i.conta_id = r.conta_id");
  await sql("ALTER TABLE comunidade_pontos DROP COLUMN reacao, ADD COLUMN em timestamptz NOT NULL DEFAULT now()");
  await sql("ALTER TABLE comunidade_perfis ADD COLUMN visto_em timestamptz NOT NULL DEFAULT now()");
  await sql(`UPDATE comunidade_perfis SET mostra = mostra || '{"pontos": true}'`);
  const { reacoes: _, ...comunidade } = await inicial(sql, "comunidade");
  await gravarInicial(sql, "comunidade", comunidade, "A reação passa a ser o ponto");
  await gravarInicial(sql, "avisos", { ...(await inicial(sql, "avisos")), ...AVISO }, "Aviso dos pontos da Comunidade");
}
/** Os pontos voltam como "gostei". Versão de conteúdo não some. */
export async function down(sql) {
  await sql("UPDATE comunidade_perfis SET mostra = mostra - 'pontos'");
  await sql("ALTER TABLE comunidade_perfis DROP COLUMN visto_em");
  await sql("ALTER TABLE comunidade_pontos DROP COLUMN em, ADD COLUMN reacao text NOT NULL DEFAULT 'gostei'");
  await sql("ALTER TABLE comunidade_pontos ALTER COLUMN reacao DROP DEFAULT");
  await sql("ALTER INDEX comunidade_pontos_conta RENAME TO comunidade_reacoes_conta");
  await sql("ALTER TABLE comunidade_pontos RENAME TO comunidade_reacoes");
}
