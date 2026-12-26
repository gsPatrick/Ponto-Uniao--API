/**
 * `imagem`, em `seguro`: o código do arquivo que a equipe enviou. Começa vazia, e o que a equipe já trocou no seguro continua valendo.
 * Desfazer não tira o campo: versão de conteúdo não some, e o código antigo o ignora ao ler.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

export async function up(sql) {
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'seguro' AND inicial ORDER BY versao DESC LIMIT 1");
  if (valor.imagem === undefined) await gravarInicial(sql, "seguro", { ...valor, imagem: "" }, "Entrou a imagem do seguro");
}
export async function down() {}
