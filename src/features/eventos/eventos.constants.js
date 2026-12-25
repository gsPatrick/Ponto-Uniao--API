export const BATIMENTO_MS = 25000;
export const CONFERIR_MS = 60000; // sessão encerrada, papel trocado ou gestor removido valem em até um minuto
export const POR_CONTA = 6; // [EX] telas abertas ao mesmo tempo
export const NO_TOTAL = 5000; // [EX] por cópia da API
export const ATRASO_MAX_BYTES = 65536; // quem não lê é desligado, para não encher a memória
/** O que pode ir na mudança. O resto (contas, empresa, permissão) só serve para escolher quem recebe. */
export const VAI_JUNTO = ["missao", "pedido", "fatura", "cobranca", "repasse", "assunto"];
