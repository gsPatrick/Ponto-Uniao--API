/** O que vale para uma recarga pedida agora. Fica gravado nela: trocar a regra ou a chave depois não muda o pedido. */
import { REGRAS_PADRAO } from "../../config/regras.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { regrasAgora } from "../regras/regras-ler.service.js";

/** Só o Pix conferido pela equipe pede comprovante, e pela regra que valia no pedido. */
export const pedeComprovante = (c) => c.modo !== "automatico" && (c.regraVersao ? regrasDe(c.regraVersao) : REGRAS_PADRAO).RECARGA_COMPROVANTE;
/** Sem dados cadastrados no painel, `receber` é nulo e o pedido segue: a empresa combina o pagamento com o Ponto União. */
export async function regraDaRecarga(transaction) {
  const { versao, valores: v } = await regrasAgora(transaction);
  const automatico = v.MODO_FINANCEIRO === "automatico", receber = automatico ? {} : v.RECEBER ?? {}; // no automático, quem recebe é o código do gateway
  return { versao, automatico, minimo: v.RECARGA_MIN, maximo: v.RECARGA_MAX, dias: v.RECARGA_DIAS, receber: ["chave", "titular", "banco", "instrucao"].some((k) => receber[k]) ? receber : null };
}
