/**
 * `tamanhos`, em `camiseta`: a lista que a equipe troca em Sistema, Motivos e listas. O que a equipe já trocou na camiseta continua valendo.
 * Desfazer não tira o campo: versão de conteúdo não some, e o código antigo o ignora ao ler.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const TAMANHOS = ["PP", "P", "M", "G", "GG", "XG"].map((nome) => ({ id: nome.toLowerCase(), nome, ligado: true }));
export async function up(sql) {
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'camiseta' AND inicial ORDER BY versao DESC LIMIT 1");
  if (valor.tamanhos === undefined) await gravarInicial(sql, "camiseta", { ...valor, tamanhos: TAMANHOS }, "Entraram os tamanhos da camiseta");
}
export async function down() {}
