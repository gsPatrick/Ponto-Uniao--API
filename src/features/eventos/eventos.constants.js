export const BATIMENTO_MS = 25000;
export const CONFERIR_MS = 60000; // sessão encerrada, papel trocado ou gestor removido valem em até um minuto
export const POR_CONTA = 6; // [EX] telas abertas ao mesmo tempo
export const NO_TOTAL = 5000; // [EX] por cópia da API
export const VAGAS_MS = 1000; // junta as vagas que mudaram neste tempo em um recado só
export const NOVAS_POR_SEGUNDO = 5; // [EX] missão nova: quantas telas por segundo são chamadas a ler de novo
export const VOLTA_MS = [3000, 12000]; // caiu a ligação: cada tela volta em um momento diferente
export const ATRASO_MAX_BYTES = 65536; // quem não lê é desligado, para não encher a memória
/** O que pode ir na mudança. O resto (contas, empresa, permissão) só serve para escolher quem recebe. */
export const VAI_JUNTO = ["missao", "pedido", "fatura", "cobranca", "repasse", "assunto"];
