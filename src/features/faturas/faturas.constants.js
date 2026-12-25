/** Iguais à folha "Contestar cobrança" do front. */
export const MOTIVOS_FATURA = ["Horas a mais", "A pessoa não veio", "Valor errado", "Cobrada duas vezes", "Outro"];
export const FORMA = { pix: "Pix", boleto: "Boleto", credito: "Crédito" };
export const PIX_HORAS = 24; // [EX] por quanto tempo o código do Pix vale
export const BOLETO_DIAS = 3; // [EX] prazo do boleto de fatura já vencida e de recarga
export const INFORMADA_DIAS = 5; // [EX] depois disso, um pagamento informado e não confirmado deixa de impedir outro
export const RECARGA_NA_TELA_DIAS = 30; // [EX] por quanto tempo a recarga resolvida ou vencida continua na tela
export const AVISA_ANTES_DIAS = 3; // [EX]
export const LIBERADA_DIAS = 7; // [EX] liberada pela equipe, a empresa ganha este prazo antes de um novo bloqueio
export const MESES_GRAFICO = 12;
export const MOTIVO_DIVIDA = "Há fatura vencida sem pagamento.";
