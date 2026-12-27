/**
 * `fatura-nao-confirmada`, em `avisos`: o que a loja lê quando a equipe não acha o pagamento que ela informou. O que a equipe já trocou nos outros avisos continua valendo.
 * Desfazer não tira o texto: versão de conteúdo não some, e o código antigo o ignora ao ler.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const ID = "fatura-nao-confirmada", TEXTO = { titulo: "O pagamento da fatura não foi confirmado", texto: "Fatura de {mes}. {motivo}", botao: "Ver fatura" };
export async function up(sql) {
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'avisos' AND inicial ORDER BY versao DESC LIMIT 1");
  if (valor[ID] === undefined) await gravarInicial(sql, "avisos", { ...valor, [ID]: TEXTO }, "Entrou o aviso de fatura não confirmada");
}
export async function down() {}
