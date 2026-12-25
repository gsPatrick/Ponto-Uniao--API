/**
 * Prazos e limites. [EX] é exemplo nosso, até o cliente definir.
 * As que usam `let` a equipe troca pelo painel (conteúdo `regras`): quem importa vê o valor novo na hora.
 * Por isso, leia dentro da função. Guardar em uma constante do arquivo congelaria o valor antigo.
 */
export const SESSAO_DIAS = 90; // [EX] sem uso
export const SESSAO_NOVA_MIN = 10; // quem entrou há pouco não repete a senha
export const CHAVES_MAX = 10; // aparelhos com rosto ou digital por conta
export const SESSAO_TOQUE_MIN = 5; // de quanto em quanto tempo anotar o último acesso
export const CODIGO_MINUTOS = 10;
export const CODIGO_TENTATIVAS = 5;
export const CODIGO_ESPERA_SEG = 30;
export const PERMISSAO_MINUTOS = 10;
export const CONVITE_DIAS = 7; // [EX]
export const IDADE_MINIMA = 18;
export const SENHA_MIN = 8;
export const SENHA_MAX = 200; // Argon2 custa memória: ninguém manda um livro
export const ARQUIVO_MB = 10;
export let VERSAO_LEGAL = "0.1";
export const DOCUMENTOS_LEGAIS = { autonomo: ["termos", "privacidade", "conta-propria"], gestor: ["termos", "privacidade"] };

/* Missões: iguais a lib/rules.js do front. [A] vem do que a referência publica. */
export let CONFIRMA_DE_H = 12; // [A]
export let CONFIRMA_ATE_H = 2; // [A] depois disso perde o lugar
export let CANCELA_ATE_H = 2; // [A]
export let ENTRADA_ANTES_MIN = 30; // [EX]
export let TOLERANCIA_MIN = 10; // [EX]
export let SUSPENSAO_DIAS = [3, 7, 15]; // [EX] cresce a cada falta na janela
export let FALTAS_JANELA_DIAS = 30; // [A]
export let EXTRA_MAX_H = 2; // [EX]
export let ADICIONAIS = [0, 10, 20, 30, 50]; // [EX]
export let NOTAS_MINIMAS = [0, 4, 4.5]; // [EX]
export const OFERECE = ["refeicao", "lanche", "transporte", "estacionamento", "armario", "uniforme"];
export let HORAS_MIN = 1, HORAS_MAX = 8, VAGAS_MAX = 20, MESES_A_FRENTE = 3; // [EX]
export const ATRASOS = [10, 20, 30, 45];
export const CODIGO_LOJA_TENTATIVAS = 5;
export const FILA_HORAS = 24; // [EX] até quando vale a hora que o celular informou
export let PRIMEIRA_PONTUACAO = 70; // [A]

/* Dinheiro */
export const REPASSE_DIA_SEMANA = 5; // sexta
export let TAXA_ANTECIPACAO_CENTAVOS = 0; // o cliente ainda vai definir
export let TAXA_MISSAO_PCT = 0; // o cliente ainda vai definir
export let FATURA_VENCE_DIA = 28; // [EX] do mês seguinte
export let FATURA_BLOQUEIA_DIAS = 5; // [EX] de atraso
export let RECARGA_MIN = 50, RECARGA_MAX = 1_000_000; // [EX]

/** O que vale sem nenhuma troca da equipe. */
export const REGRAS_PADRAO = {
  CONFIRMA_DE_H, CONFIRMA_ATE_H, CANCELA_ATE_H, ENTRADA_ANTES_MIN, TOLERANCIA_MIN, SUSPENSAO_DIAS, FALTAS_JANELA_DIAS, EXTRA_MAX_H, ADICIONAIS, NOTAS_MINIMAS,
  HORAS_MIN, HORAS_MAX, VAGAS_MAX, MESES_A_FRENTE, PRIMEIRA_PONTUACAO, TAXA_ANTECIPACAO_CENTAVOS, TAXA_MISSAO_PCT, FATURA_VENCE_DIA, FATURA_BLOQUEIA_DIAS, RECARGA_MIN, RECARGA_MAX,
};
export function aplicarRegras(valores) {
  ({
  CONFIRMA_DE_H, CONFIRMA_ATE_H, CANCELA_ATE_H, ENTRADA_ANTES_MIN, TOLERANCIA_MIN, SUSPENSAO_DIAS, FALTAS_JANELA_DIAS, EXTRA_MAX_H, ADICIONAIS, NOTAS_MINIMAS,
  HORAS_MIN, HORAS_MAX, VAGAS_MAX, MESES_A_FRENTE, PRIMEIRA_PONTUACAO, TAXA_ANTECIPACAO_CENTAVOS, TAXA_MISSAO_PCT, FATURA_VENCE_DIA, FATURA_BLOQUEIA_DIAS, RECARGA_MIN, RECARGA_MAX,
  } = { ...REGRAS_PADRAO, ...valores });
}
export const aplicarVersaoLegal = (versao) => { VERSAO_LEGAL = versao; };
