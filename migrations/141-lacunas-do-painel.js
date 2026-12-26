/**
 * O que faltava às páginas do painel.
 *   missoes.cancelada_motivo   por que a empresa cancelou, se ela disser. Só a equipe lê
 *   posicoes_cep.cidade e uf   a cidade do CEP, para a ficha da pessoa e da empresa. NULL: ainda não perguntada; a tarefa das posições completa
 *   auditoria_decisoes         a lista de casos já decididos sem ler a auditoria inteira
 * A chave `motivosDaEquipe`, em conteudos_versoes, guarda os motivos prontos de não aprovar, bloquear e desativar.
 * Desfazer não tira a chave: versão de conteúdo não some, e o código antigo a ignora.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const itens = (pares) => pares.map(([id, nome]) => ({ id, nome, ligado: true }));
const MOTIVOS = {
  cadastro: itens([["outra", "O documento é de outra pessoa"], ["dados", "Os dados não batem com o documento"], ["repetida", "Já existe outra conta com estes dados"]]),
  desativarAutonomo: itens([["pedido", "A pessoa pediu"], ["regras", "Não seguiu as regras do Ponto União"], ["contato", "Não conseguimos falar com você"]]),
  desativarEmpresa: itens([["pedido", "A empresa pediu"], ["regras", "Não seguiu as regras do Ponto União"], ["contato", "Não conseguimos falar com a empresa"]]),
  bloquearEmpresa: itens([["endereco", "Endereço da loja em análise"], ["resposta", "A loja não respondeu à equipe"], ["regras", "Não seguiu as regras do Ponto União"]]),
};
export async function up(sql) {
  await sql("ALTER TABLE missoes ADD COLUMN cancelada_motivo text NOT NULL DEFAULT ''");
  await sql("ALTER TABLE posicoes_cep ADD COLUMN cidade text, ADD COLUMN uf text");
  await sql("CREATE INDEX auditoria_decisoes ON auditoria (id DESC) WHERE acao IN ('horas.pessoa','horas.loja','horas.outro','negada.certa','negada.falta','suspensao.aceitar','suspensao.negar','falta.desfazer.equipe')");
  await gravarInicial(sql, "motivosDaEquipe", MOTIVOS);
}
export async function down(sql) {
  await sql("DROP INDEX auditoria_decisoes");
  await sql("ALTER TABLE posicoes_cep DROP COLUMN cidade, DROP COLUMN uf");
  await sql("ALTER TABLE missoes DROP COLUMN cancelada_motivo");
}
