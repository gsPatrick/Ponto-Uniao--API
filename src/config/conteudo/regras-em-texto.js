/** Dos nomes daqui para os de config/regras-texto, que são os do front. */
import { duvidasDe, frases } from "../regras-texto/frases.js";

const igual = (v) => v, emHoras = (min) => min / 60;
const NOMES = {
  CONFIRMA_DE_H: ["CONFIRM_FROM"], CONFIRMA_ATE_H: ["CONFIRM_UNTIL"], CANCELA_ATE_H: ["CANCEL_UNTIL"], ENTRADA_ANTES_MIN: ["CHECKIN_FROM", emHoras], TOLERANCIA_MIN: ["TOLERANCE", emHoras],
  SUSPENSAO_DIAS: ["PAUSE_DAYS"], FALTAS_JANELA_DIAS: ["ABSENCE_WINDOW"], SUSPENSAO_SEM_CONFIRMAR_H: ["PAUSE_UNCONFIRMED"], EXTRA_MAX_H: ["EXTRA_MAX"],
  RESERVA_DIAS: ["BOOK_AHEAD"], SEGUIDAS_MAX: ["ROW_MAX"], SEGUIDAS_ESCOPO: ["ROW_SCOPE"], SEGUIDAS_PAUSA_DIAS: ["ROW_REST"],
  REPASSE_DIA_SEMANA: ["PAYOUT_DAY"], TAXA_ANTECIPACAO_PCT: ["ADVANCE_FEE"], RECARGA_MIN: ["TOPUP_MIN"], FATURA_LIGADA: ["BILLING"], ANTECIPACAO_LIGADA: ["ADVANCE"], CURSOS_LIGADOS: ["COURSES"], SEGURO_LIGADO: ["INSURANCE"], COBRANCA_TAXA: ["FEE_FROM"], TAXA_MISSAO_PCT: ["COMPANY_FEE"],
  VALOR_HORA_TIPO: ["RATE_KIND"], VALOR_HORA_PISO: ["RATE_MIN"], VALOR_HORA_TETO: ["RATE_MAX"], HORAS_MIN: ["HOURS_MIN"], HORAS_MAX: ["HOURS_MAX"], VAGAS_MAX: ["SEATS_MAX"], MESES_A_FRENTE: ["MONTHS_AHEAD"],
  GUARDA_ACESSO_MESES: ["ACCESS_KEEP"], SEGURO_ANTES_H: ["COVER_BEFORE"], SEGURO_DEPOIS_H: ["COVER_AFTER"],
  ADICIONAIS: ["BONUS"], NOTAS_MINIMAS: ["MIN_RATING"], FALTA_DESFAZER_H: ["UNDO_ABSENCE"], SAIDA_ATE_MIN: ["CHECKOUT_UNTIL", emHoras],
};
const traduzir = (valores) => ({ ...Object.fromEntries(Object.entries(NOMES).map(([regra, [nome, conta = igual]]) => [nome, conta(valores[regra])])), ROLES: (valores.FUNCOES ?? []).map(({ nome, ativa }) => ({ name: nome, inactive: ativa === false })) });
/** As exceções de uma função com os nomes da tela. A taxa só vai para a empresa: em qualquer outro lugar, ela sai. */
export const excecoesNaTela = (regras = {}, publico) => Object.fromEntries(Object.entries(regras).filter(([r]) => NOMES[r] && (publico === "empresa" || r !== "TAXA_MISSAO_PCT")).map(([r, v]) => { const [nome, conta = igual] = NOMES[r]; return [nome, conta(v)]; }));
/** As frases com os números daquelas regras. A taxa só entra nas da empresa. dados: { contatos, empresa, privacidade } do painel. */
export function frasesDe(valores, publico, dados) {
  const { COMPANY_FEE, FEE_FROM, ...comuns } = traduzir(valores);
  return frases(publico === "empresa" ? { ...comuns, COMPANY_FEE, FEE_FROM } : comuns, dados);
}
/** As dúvidas sem as perguntas de parte desligada. As {chaves} continuam lá. */
export const duvidasLigadas = (perguntas, valores) => duvidasDe(perguntas, traduzir(valores));
/** Linha de `regras_versoes` como o texto entende: { versao, em, mudou }. */
export const emTexto = ({ versao, em, mudancas }) => ({ versao, em, mudou: mudancas.filter((m) => NOMES[m.regra]).map(({ regra, antes, depois }) => { const [nome, conta = igual] = NOMES[regra]; return { regra: nome, antes: conta(antes), depois: conta(depois) }; }) });
