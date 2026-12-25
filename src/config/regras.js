/**
 * Prazos e limites. [EX] é exemplo nosso, até o cliente definir. [C] é decisão do cliente (Maturacao/13-regras-definidas.md).
 * Aqui ficam só os valores da versão 1. As que usam `let` a equipe troca pelo painel, e cada troca é uma versão em `regras_versoes`.
 * O `let` serve para MOSTRAR a regra atual (textos, limites de formulário), lido sempre dentro da função.
 * Ação nova que grava usa `regrasAgora(transaction)`; registro que já existe usa `regrasDe(versao)`. Veja features/regras/regras.service.js.
 */
export const SESSAO_DIAS = 90; // [EX] sem uso
export const SESSAO_NOVA_MIN = 10; // quem entrou há pouco não repete a senha
export const CHAVES_MAX = 10; // aparelhos com rosto ou digital por conta
export const SESSAO_TOQUE_MIN = 5; // de quanto em quanto tempo anotar o último acesso
export const CODIGO_MINUTOS = 10;
export const CODIGO_TENTATIVAS = 5;
export const CODIGO_ESPERA_SEG = 30;
export const PERMISSAO_MINUTOS = 10;
export let CONVITE_DIAS = 7; // [EX] validade do convite de gestor; o prazo fica gravado em cada convite
export let FRAUDE_BLOQUEIA_CONTA = true; // [C] suspeita marcada pela equipe trava reservas novas da conta toda; só a equipe vê esta regra
export let FRAUDE_BLOQUEIA_EMPRESA = true; // [C] suspeita em documento de empresa trava publicações novas; só a equipe vê esta regra
export let PROCURADOR_PRECISA_PROCURACAO = true; // [C] quem abriu a conta com procuração só publica com ela aprovada; só a equipe vê esta regra
export let VERIFICACAO_ENTRA_TURMA = true; // [EX] conta em verificação se inscreve em curso presencial; só a equipe vê esta regra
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
export let SAIDA_ATE_MIN = 30; // [EX] depois do fim, até quando o check-out ainda vale; passou disso, a pessoa informa os horários
export let TOLERANCIA_MIN = 10; // [EX]
export let SUSPENSAO_DIAS = [1, 3, 7]; // [C] 24 h, 72 h e 7 dias, contados da hora da falta
export let SUSPENSAO_SEM_CONFIRMAR_H = 24; // [C] suspende; [EX] as horas. Não conta como falta
export let RESERVA_DIAS = 5; // [C] quantos dias à frente a pessoa vê e reserva
/** [C] Trava contra vínculo: missões seguidas da mesma pessoa na mesma unidade. [EX] A pausa que recomeça a conta. */
export let SEGUIDAS_MAX = 3, SEGUIDAS_PAUSA_DIAS = 1; // máximo 0 desliga o limite
export let SEGUIDAS_ESCOPO = "unidade"; // [EX] ou "empresa": falta o advogado dizer
export let FALTAS_JANELA_DIAS = 30; // [A]
export let FALTA_DESFAZER_H = 48; // [C] contadas de quando a loja marcou a falta; depois, só a equipe desfaz
export let EXTRA_MAX_H = 2; // [EX]
export let ADICIONAIS = [0, 10, 20, 30, 50]; // [EX]
export let NOTAS_MINIMAS = [0, 4, 4.5]; // [EX]
export const OFERECE = ["refeicao", "lanche", "transporte", "estacionamento", "armario", "uniforme"];
export let HORAS_MIN = 1, HORAS_MAX = 8, VAGAS_MAX = 20, MESES_A_FRENTE = 3; // [EX]
export const ATRASOS = [10, 20, 30, 45];
export const CODIGO_LOJA_TENTATIVAS = 5;
export const FILA_HORAS = 24; // [EX] até quando vale a hora que o celular informou
export let PRIMEIRA_PONTUACAO = 70; // [A]
export let PERTO_KM = 30; // [EX] até onde uma missão nova vira o aviso "perto de você"

/* Dinheiro */
export let REPASSE_DIA_SEMANA = 5; // [EX] sexta. 0 é domingo
export let TAXA_ANTECIPACAO_PCT = 2; // [EX] o cliente quer taxa, falta dizer quanto
export let ANTECIPACAO_DIAS_UTEIS = 1, ANTECIPACAO_ATE_H = 22; // [EX] o Pix antecipado sai até esta hora do próximo dia útil
export let CARTEIRA_ANALISE_DIAS = 3; // [C] 72 horas úteis para conferir a carteira de trabalho
export let TURMA_LUGARES = 20; // [EX] lugares com que uma turma presencial nova começa
export let TURMA_CANCELA_ATE_H = 24; // [EX] cancelar a inscrição na turma; 0 é até o começo
export let TAXA_MISSAO_PCT = 10; // [C] a empresa paga por cima do valor da pessoa; o autônomo nunca vê
export let FATURA_VENCE_DIA = 28; // [EX] do mês seguinte
export let FATURA_BLOQUEIA_DIAS = 5; // [EX] de atraso
export let RECARGA_MIN = 50, RECARGA_MAX = 1_000_000; // [EX]
export let RECARGA_DIAS = 3; // [EX] prazo para pagar uma recarga pedida

/** [C] A empresa paga antes, com saldo. A fatura mensal fica pronta, mas desligada. */
export let FATURA_LIGADA = false;
export let SALDO_BAIXO = 200; // [EX] em reais: abaixo disto, a unidade recebe um aviso por recarga
/** [C] Vida fica de fora. O código e o que a pessoa guardou continuam; mude para `true` e ela volta. */
export const VIDA_LIGADA = false;

/** [EX] Chave Pix trocada há menos dias que isto aparece com alerta para a equipe antes de pagar. 0: só a troca feita depois do pedido. */
export let CHAVE_PIX_RECENTE_DIAS = 7;

/** Os valores da versão 1. */
export const REGRAS_PADRAO = Object.freeze({
  CONFIRMA_DE_H, CONFIRMA_ATE_H, CANCELA_ATE_H, ENTRADA_ANTES_MIN, SAIDA_ATE_MIN, TOLERANCIA_MIN, SUSPENSAO_DIAS, FALTAS_JANELA_DIAS, FALTA_DESFAZER_H, SUSPENSAO_SEM_CONFIRMAR_H, EXTRA_MAX_H,
  RESERVA_DIAS, SEGUIDAS_MAX, SEGUIDAS_ESCOPO, SEGUIDAS_PAUSA_DIAS, ADICIONAIS, NOTAS_MINIMAS, HORAS_MIN, HORAS_MAX, VAGAS_MAX, MESES_A_FRENTE, PRIMEIRA_PONTUACAO, PERTO_KM, CARTEIRA_ANALISE_DIAS,
  TAXA_MISSAO_PCT, REPASSE_DIA_SEMANA, TAXA_ANTECIPACAO_PCT, ANTECIPACAO_DIAS_UTEIS, ANTECIPACAO_ATE_H, RECARGA_MIN, RECARGA_MAX, RECARGA_DIAS, SALDO_BAIXO,
  FATURA_LIGADA, FATURA_VENCE_DIA, FATURA_BLOQUEIA_DIAS, CONVITE_DIAS, TURMA_LUGARES, TURMA_CANCELA_ATE_H, FRAUDE_BLOQUEIA_CONTA, FRAUDE_BLOQUEIA_EMPRESA, PROCURADOR_PRECISA_PROCURACAO, VERIFICACAO_ENTRA_TURMA, CHAVE_PIX_RECENTE_DIAS,
});
/** Para onde a empresa manda o dinheiro da recarga. Vazio não bloqueia nada: ela combina o pagamento por fora. */
export const RECEBER_PADRAO = Object.freeze({ chave: "", titular: "", banco: "", instrucao: "" });
export function aplicarRegras(valores) {
  ({
  CONFIRMA_DE_H, CONFIRMA_ATE_H, CANCELA_ATE_H, ENTRADA_ANTES_MIN, SAIDA_ATE_MIN, TOLERANCIA_MIN, SUSPENSAO_DIAS, FALTAS_JANELA_DIAS, FALTA_DESFAZER_H, SUSPENSAO_SEM_CONFIRMAR_H, EXTRA_MAX_H,
  RESERVA_DIAS, SEGUIDAS_MAX, SEGUIDAS_ESCOPO, SEGUIDAS_PAUSA_DIAS, ADICIONAIS, NOTAS_MINIMAS, HORAS_MIN, HORAS_MAX, VAGAS_MAX, MESES_A_FRENTE, PRIMEIRA_PONTUACAO, PERTO_KM, CARTEIRA_ANALISE_DIAS,
  TAXA_MISSAO_PCT, REPASSE_DIA_SEMANA, TAXA_ANTECIPACAO_PCT, ANTECIPACAO_DIAS_UTEIS, ANTECIPACAO_ATE_H, RECARGA_MIN, RECARGA_MAX, RECARGA_DIAS, SALDO_BAIXO,
  FATURA_LIGADA, FATURA_VENCE_DIA, FATURA_BLOQUEIA_DIAS, CONVITE_DIAS, TURMA_LUGARES, TURMA_CANCELA_ATE_H, FRAUDE_BLOQUEIA_CONTA, FRAUDE_BLOQUEIA_EMPRESA, PROCURADOR_PRECISA_PROCURACAO, VERIFICACAO_ENTRA_TURMA, CHAVE_PIX_RECENTE_DIAS,
  } = { ...REGRAS_PADRAO, ...valores });
}
export const aplicarVersaoLegal = (versao) => { VERSAO_LEGAL = versao; };
