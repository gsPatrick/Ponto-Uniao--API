/**
 * A lista `cancelamento`, em `motivos`: por que a empresa cancelou a missão. O que a equipe já trocou nas outras listas continua valendo.
 * Desfazer não tira a lista: versão de conteúdo não some, e o código antigo a ignora.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const cancelamento = [["nao-preciso", "Não preciso mais"], ["engano", "Publiquei errado"], ["data", "Mudou o dia ou o horário"], ["fechada", "A loja não vai abrir"], ["outro", "Outro"]].map(([id, nome]) => ({ id, nome, ligado: true }));
export async function up(sql) {
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'motivos' AND inicial ORDER BY versao DESC LIMIT 1");
  if (!valor.cancelamento) await gravarInicial(sql, "motivos", { ...valor, cancelamento }, "Entrou a lista de motivos do cancelamento");
}
export async function down() {}
