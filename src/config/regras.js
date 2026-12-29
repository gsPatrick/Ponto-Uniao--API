/**
 * Prazos e limites. [EX] é exemplo nosso, até o cliente definir. [C] é decisão do cliente (Maturacao/13-regras-definidas.md).
 * Aqui ficam só os valores da versão 1. As que usam `let` a equipe troca pelo painel, e cada troca é uma versão em `regras_versoes`.
 * O `let` serve para MOSTRAR a regra atual (textos, limites de formulário), lido sempre dentro da função.
 * Ação nova que grava usa `regrasAgora(transaction)`; registro que já existe usa `regrasDe(versao)`. Veja features/regras/regras.service.js.
 */
export const SESSAO_DIAS = 90; // [EX] sem uso
export const SESSAO_EQUIPE_MAX_DIAS = 7; // segurança: depois disso a equipe entra de novo, mesmo usando todo dia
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
export const IDADE_MINIMA = 18; // fixa de propósito: menor de idade não pode trabalhar assim, e nenhum ajuste do painel muda isso
export const SENHA_MIN = 8;
export const SENHA_MAX = 200; // Argon2 custa memória: ninguém manda um livro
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
export let HORAS_MIN = 1, HORAS_MAX = 8, VAGAS_MAX = 20, MESES_A_FRENTE = 3; // [EX]
/** [EX] Quem decide o valor da hora: "fixo" vale a tabela, "minimo" a empresa pode pagar mais, "sugerido" a empresa muda como quiser. Em R$, antes do adicional; 0 é sem piso e sem teto. */
export let VALOR_HORA_TIPO = "fixo", VALOR_HORA_PISO = 0, VALOR_HORA_TETO = 0;
export const CODIGO_LOJA_TENTATIVAS = 5;
export const FILA_HORAS = 24; // [EX] até quando vale a hora que o celular informou
export let PRIMEIRA_PONTUACAO = 70; // [A]
export let PERTO_KM = 30; // [EX] até onde uma missão nova vira o aviso "perto de você"

/* Dinheiro */
export let REPASSE_DIA_SEMANA = 5; // [EX] sexta. 0 é domingo
export let REPASSE_FERIADO = "depois"; // [EX] dia do Pix em feriado: "depois" próximo dia útil, "antes" dia útil anterior, "manter" não muda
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
/** [EX] Chave Pix trocada há menos dias que isto aparece com alerta para a equipe antes de pagar. 0: só a troca feita depois do pedido. */
export let CHAVE_PIX_RECENTE_DIAS = 7;

/**
 * [EX], menos a Vida. Estas não têm `let`: leia `regra.NOME`, sempre dentro da função, com o mesmo cuidado das de cima.
 * O que é lei, segurança ou limite técnico não entra aqui.
 */
const OUTRAS = {
  // Dinheiro
  FATURA_PIX_H: 24, BOLETO_DIAS: 3, PAGAMENTO_INFORMADO_DIAS: 5, FATURA_AVISA_DIAS: 3, FATURA_LIBERADA_DIAS: 7, RECARGAS_PRONTAS: [200, 500, 1000, 5000],
  RECARGA_NA_TELA_DIAS: 30, RECARGA_COMPROVANTE: true, LIMITE_AVISO_PCT: 80,
  // Publicar
  MADRUGADA_DE_H: 22, MADRUGADA_ATE_H: 5, ADICIONAL_NOITE_PCT: 20, ADICIONAL_DOMINGO_PCT: 20, ADICIONAL_FACULTATIVO_PCT: 20, ADICIONAL_FERIADO_PCT: 50, VAGA_VAZIA_H: 24,
  // Reserva
  ATRASOS: [10, 20, 30, 45],
  // Pontuação e conquistas
  PESO_NOTA: 40, PESO_PRESENCA: 40, PESO_EXPERIENCIA: 20, EXPERIENCIA_MISSOES: 25, PONTUACAO_VALE: "todos", SELO_CONFIANCA_NOTA: 4.5, SELO_CONFIANCA_MISSOES: 10,
  SELO_PONTUAL_PCT: 95, SELO_PONTUAL_MISSOES: 5, META_MISSOES: [1, 10, 25, 50, 100], META_FUNCOES: 3, META_PIX: 5, META_NOTA: 4.8, META_CINCO: [10, 30], META_CURSOS: [1, 3],
  // Início do autônomo: por quantos dias uma missão feita pede a nota da loja no destaque. 0 não pede; em Missões, dá para avaliar sempre
  NOTA_NO_INICIO_DIAS: 7,
  // Seguro, antes e depois da missão
  SEGURO_ANTES_H: 2, SEGURO_DEPOIS_H: 2,
  // Contas
  SESSAO_EQUIPE_H: 12, // [EX] sem uso; o teto de 7 dias é fixo
  GUARDA_ACESSO_MESES: 6, USO_GUARDA_MESES: 12, RASCUNHO_DIAS: 180, GUARDA_DOCUMENTOS_MESES: 0, GUARDA_CONTRATO_MESES: 0,
  // Arquivos: [C] o tamanho do anexo; [EX] os outros
  ARQUIVO_MB: 10, ANEXO_MB: 5, ANEXOS_POR_MENSAGEM: 5, CURSO_VIDEO_MB: 300, CURSO_VIDEO_INTEIRO: true, AVISO_VALE_H: 24, CAMISETA_LEMBRA_H: 48, CAMISETA_VALOR: 49.99, CAMISETA_ENTREGA: 0, CAMISETA_PRAZO_DE: 10, CAMISETA_PRAZO_ATE: 15,
  // Localização durante a missão: só com o aplicativo aberto, e só a equipe vê [C]. O intervalo e a guarda são [EX]
  LOCALIZACAO_LIGADA: true, LOCALIZACAO_OBRIGATORIA: false, LOCALIZACAO_CADA_MIN: 5, LOCALIZACAO_GUARDA_DIAS: 90, TROCA_EMPRESA_PEDE_ACEITE: true,
  // Dinheiro automático: só o dono troca, com a senha
  MODO_FINANCEIRO: "manual", COBRANCA_TAXA: "adicional_empresa", GATEWAY_TESTE_VALE_H: 24, GATEWAY_ANTIGA_DIAS: 30, GATEWAY_AVISA_DIAS: [1, 7, 15, 30],
  TARIFA_GATEWAY: "ponto_uniao", SAIDA_TENTA_MIN: 60,
  // Prazo interno da equipe em cada fila, em horas corridas. 0 é sem prazo: ninguém prometeu nenhum
  PRAZO_CADASTROS_H: 0, PRAZO_REVISOES_H: 0, PRAZO_DOCUMENTOS_H: 0, PRAZO_ALERTAS_H: 0, PRAZO_VINCULOS_H: 0, PRAZO_TURMAS_H: 0, PRAZO_HORAS_H: 0, PRAZO_NEGADAS_H: 0, PRAZO_SUSPENSOES_H: 0, PRAZO_CONTESTACOES_H: 0, PRAZO_AVALIACOES_H: 0, PRAZO_RETIDOS_H: 0, PRAZO_SUPORTE_H: 0, PRAZO_SEGURO_H: 0, PRAZO_CONTAS_H: 0, PRAZO_RECARGAS_H: 0, PRAZO_PIX_FALHOU_H: 0, PRAZO_ENCERRAMENTOS_H: 0, PRAZO_COMUNIDADE_H: 0, PRAZO_CAMISETAS_H: 0, PRAZO_DICAS_H: 0,
  // Partes do aplicativo que ligam e desligam. A Vida fica de fora por decisão do cliente [C]; o que a pessoa guardou continua
  // A Comunidade espera o advogado aprovar os termos dela: quem liga é a equipe, no painel. Na demonstração do front, ela aparece ligada
  VIDA_LIGADA: false, COMUNIDADE_LIGADA: false, CAMISETA_LIGADA: true, CAMISETA_OBRIGATORIA: true, CAMISETA_NA_RESERVA: true, SUSPENSAO_SEM_ANTECIPAR: false, SEGURO_LIGADO: true, CURSOS_LIGADOS: true, TURMAS_LIGADAS: true, ANTECIPACAO_LIGADA: true,
};
/** Os valores da versão 1. */
export const REGRAS_PADRAO = Object.freeze({
  CONFIRMA_DE_H, CONFIRMA_ATE_H, CANCELA_ATE_H, ENTRADA_ANTES_MIN, SAIDA_ATE_MIN, TOLERANCIA_MIN, SUSPENSAO_DIAS, FALTAS_JANELA_DIAS, FALTA_DESFAZER_H, SUSPENSAO_SEM_CONFIRMAR_H, EXTRA_MAX_H,
  RESERVA_DIAS, SEGUIDAS_MAX, SEGUIDAS_ESCOPO, SEGUIDAS_PAUSA_DIAS, ADICIONAIS, NOTAS_MINIMAS, HORAS_MIN, HORAS_MAX, VAGAS_MAX, MESES_A_FRENTE, VALOR_HORA_TIPO, VALOR_HORA_PISO, VALOR_HORA_TETO, PRIMEIRA_PONTUACAO, PERTO_KM, CARTEIRA_ANALISE_DIAS,
  TAXA_MISSAO_PCT, REPASSE_DIA_SEMANA, REPASSE_FERIADO, TAXA_ANTECIPACAO_PCT, ANTECIPACAO_DIAS_UTEIS, ANTECIPACAO_ATE_H, RECARGA_MIN, RECARGA_MAX, RECARGA_DIAS, SALDO_BAIXO,
  FATURA_LIGADA, FATURA_VENCE_DIA, FATURA_BLOQUEIA_DIAS, CONVITE_DIAS, TURMA_LUGARES, TURMA_CANCELA_ATE_H, FRAUDE_BLOQUEIA_CONTA, FRAUDE_BLOQUEIA_EMPRESA, PROCURADOR_PRECISA_PROCURACAO, VERIFICACAO_ENTRA_TURMA, CHAVE_PIX_RECENTE_DIAS, ...OUTRAS,
});
/** Todas as que valem agora, por nome. */
export const regra = { ...REGRAS_PADRAO };
/** Para onde a empresa manda o dinheiro da recarga. Vazio não bloqueia nada: ela combina o pagamento por fora. */
export const RECEBER_PADRAO = Object.freeze({ tipo: "", chave: "", titular: "", banco: "", instrucao: "" });
export function aplicarRegras(valores) {
  Object.assign(regra, REGRAS_PADRAO, valores);
  ({
  CONFIRMA_DE_H, CONFIRMA_ATE_H, CANCELA_ATE_H, ENTRADA_ANTES_MIN, SAIDA_ATE_MIN, TOLERANCIA_MIN, SUSPENSAO_DIAS, FALTAS_JANELA_DIAS, FALTA_DESFAZER_H, SUSPENSAO_SEM_CONFIRMAR_H, EXTRA_MAX_H,
  RESERVA_DIAS, SEGUIDAS_MAX, SEGUIDAS_ESCOPO, SEGUIDAS_PAUSA_DIAS, ADICIONAIS, NOTAS_MINIMAS, HORAS_MIN, HORAS_MAX, VAGAS_MAX, MESES_A_FRENTE, VALOR_HORA_TIPO, VALOR_HORA_PISO, VALOR_HORA_TETO, PRIMEIRA_PONTUACAO, PERTO_KM, CARTEIRA_ANALISE_DIAS,
  TAXA_MISSAO_PCT, REPASSE_DIA_SEMANA, REPASSE_FERIADO, TAXA_ANTECIPACAO_PCT, ANTECIPACAO_DIAS_UTEIS, ANTECIPACAO_ATE_H, RECARGA_MIN, RECARGA_MAX, RECARGA_DIAS, SALDO_BAIXO,
  FATURA_LIGADA, FATURA_VENCE_DIA, FATURA_BLOQUEIA_DIAS, CONVITE_DIAS, TURMA_LUGARES, TURMA_CANCELA_ATE_H, FRAUDE_BLOQUEIA_CONTA, FRAUDE_BLOQUEIA_EMPRESA, PROCURADOR_PRECISA_PROCURACAO, VERIFICACAO_ENTRA_TURMA, CHAVE_PIX_RECENTE_DIAS,
  } = { ...REGRAS_PADRAO, ...valores });
}
export const aplicarVersaoLegal = (versao) => { VERSAO_LEGAL = versao; };
