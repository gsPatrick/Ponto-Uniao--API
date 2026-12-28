/** O que vale para uma recarga pedida agora. Fica gravado nela: trocar a regra ou a chave depois não muda o pedido. */
import { regrasAgora } from "../regras/regras-ler.service.js";

/** Sem dados cadastrados no painel, `receber` é nulo e o pedido segue: a empresa combina o pagamento com o Ponto União. */
export async function regraDaRecarga(transaction) {
  const { versao, valores: v } = await regrasAgora(transaction);
  const automatico = v.MODO_FINANCEIRO === "automatico", receber = automatico ? {} : v.RECEBER ?? {}; // no automático, quem recebe é o código do gateway
  return { versao, automatico, minimo: v.RECARGA_MIN, maximo: v.RECARGA_MAX, dias: v.RECARGA_DIAS, receber: ["chave", "titular", "banco", "instrucao"].some((k) => receber[k]) ? receber : null };
}
