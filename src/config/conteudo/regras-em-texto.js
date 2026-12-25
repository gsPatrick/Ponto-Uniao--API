/** Dos nomes daqui para os de config/regras-texto, que são os do front. */
import { frases } from "../regras-texto/frases.js";

const igual = (v) => v, emHoras = (min) => min / 60;
const NOMES = {
  CONFIRMA_DE_H: ["CONFIRM_FROM"], CONFIRMA_ATE_H: ["CONFIRM_UNTIL"], CANCELA_ATE_H: ["CANCEL_UNTIL"], ENTRADA_ANTES_MIN: ["CHECKIN_FROM", emHoras], TOLERANCIA_MIN: ["TOLERANCE", emHoras],
  SUSPENSAO_DIAS: ["PAUSE_DAYS"], FALTAS_JANELA_DIAS: ["ABSENCE_WINDOW"], SUSPENSAO_SEM_CONFIRMAR_H: ["PAUSE_UNCONFIRMED"], EXTRA_MAX_H: ["EXTRA_MAX"],
  RESERVA_DIAS: ["BOOK_AHEAD"], SEGUIDAS_MAX: ["ROW_MAX"], SEGUIDAS_ESCOPO: ["ROW_SCOPE"], SEGUIDAS_PAUSA_DIAS: ["ROW_REST"],
  REPASSE_DIA_SEMANA: ["PAYOUT_DAY"], TAXA_ANTECIPACAO_PCT: ["ADVANCE_FEE"], RECARGA_MIN: ["TOPUP_MIN"], FATURA_LIGADA: ["BILLING"], TAXA_MISSAO_PCT: ["COMPANY_FEE"],
};
const traduzir = (valores) => Object.fromEntries(Object.entries(NOMES).map(([regra, [nome, conta = igual]]) => [nome, conta(valores[regra])]));
/** As frases com os números daquelas regras. A taxa só entra nas da empresa. */
export function frasesDe(valores, publico) {
  const { COMPANY_FEE, ...comuns } = traduzir(valores);
  return frases(publico === "empresa" ? { ...comuns, COMPANY_FEE } : comuns);
}
/** Linha de `regras_versoes` como o texto entende: { versao, em, mudou }. */
export const emTexto = ({ versao, em, mudancas }) => ({ versao, em, mudou: mudancas.filter((m) => NOMES[m.regra]).map(({ regra, antes, depois }) => { const [nome, conta = igual] = NOMES[regra]; return { regra: nome, antes: conta(antes), depois: conta(depois) }; }) });
