/**
 * arquivos.guardar_ate: até quando fica o documento de quem excluiu a conta ou da empresa que encerrou. Vazio: sem prazo marcado.
 * O dia é gravado na saída, pela regra que valia: trocar a regra depois não mexe em quem já saiu.
 * A política de privacidade passa a dizer o prazo com {chaves}, para acompanhar a regra.
 */
import { trocarNoInicial, voltarNoInicial } from "../src/utils/conteudo-inicial.js";

const TROCAS = [
  ["Quando você exclui a conta, apagamos as suas fotos, os seus documentos e a sua carteira de trabalho.", "Quando você exclui a conta, {documentos_guarda}"],
  ["ficam enquanto a empresa existir, mesmo que quem enviou saia.", "ficam enquanto a empresa existir, mesmo que quem enviou saia. {contrato_guarda}"],
];
export async function up(sql) {
  await sql("ALTER TABLE arquivos ADD COLUMN guardar_ate timestamptz");
  await sql("CREATE INDEX arquivos_guardar_ate ON arquivos (guardar_ate) WHERE guardar_ate IS NOT NULL");
  await trocarNoInicial(sql, "legal", TROCAS, "O prazo de guarda dos documentos passa a acompanhar a regra");
}
/** Sem a coluna, ninguém saberia quando apagar o que ficou guardado: com algum guardado, desfazer é recusado. */
export async function down(sql) {
  const [[{ n }]] = await sql("SELECT count(*)::int AS n FROM arquivos WHERE guardar_ate IS NOT NULL");
  if (n) throw new Error("Há documentos guardados com prazo: desfazer perderia o dia de apagar.");
  await voltarNoInicial(sql, "legal", TROCAS);
  await sql("ALTER TABLE arquivos DROP COLUMN guardar_ate");
}
