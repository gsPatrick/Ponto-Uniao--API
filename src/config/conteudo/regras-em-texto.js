/** Dos nomes daqui para os de config/regras-texto, que são os do front. */
import { duvidasDe, frases } from "../regras-texto/frases.js";

const igual = (v) => v, emHoras = (min) => min / 60;
const NOMES = {
  CONFIRMA_DE_H: ["CONFIRM_FROM"], CONFIRMA_ATE_H: ["CONFIRM_UNTIL"], CANCELA_ATE_H: ["CANCEL_UNTIL"], ENTRADA_ANTES_MIN: ["CHECKIN_FROM", emHoras], TOLERANCIA_MIN: ["TOLERANCE", emHoras],
  SUSPENSAO_DIAS: ["PAUSE_DAYS"], FALTAS_JANELA_DIAS: ["ABSENCE_WINDOW"], SUSPENSAO_SEM_CONFIRMAR_H: ["PAUSE_UNCONFIRMED"], EXTRA_MAX_H: ["EXTRA_MAX"],
  RESERVA_DIAS: ["BOOK_AHEAD"], SEGUIDAS_MAX: ["ROW_MAX"], SEGUIDAS_ESCOPO: ["ROW_SCOPE"], SEGUIDAS_PAUSA_DIAS: ["ROW_REST"],
  REPASSE_DIA_SEMANA: ["PAYOUT_DAY"], REPASSE_FERIADO: ["PAYOUT_HOLIDAY"], TAXA_ANTECIPACAO_PCT: ["ADVANCE_FEE"], RECARGA_MIN: ["TOPUP_MIN"], FATURA_LIGADA: ["BILLING"], ANTECIPACAO_LIGADA: ["ADVANCE"], CURSOS_LIGADOS: ["COURSES"], SEGURO_LIGADO: ["INSURANCE"], COBRANCA_TAXA: ["FEE_FROM"], TAXA_MISSAO_PCT: ["COMPANY_FEE"],
  VALOR_HORA_TIPO: ["RATE_KIND"], VALOR_HORA_PISO: ["RATE_MIN"], VALOR_HORA_TETO: ["RATE_MAX"], HORAS_MIN: ["HOURS_MIN"], HORAS_MAX: ["HOURS_MAX"], VAGAS_MAX: ["SEATS_MAX"], MESES_A_FRENTE: ["MONTHS_AHEAD"],
  LOCALIZACAO_LIGADA: ["PLACE"], LOCALIZACAO_OBRIGATORIA: ["PLACE_REQUIRED"], LOCALIZACAO_GUARDA_DIAS: ["PLACE_KEEP"], GUARDA_ACESSO_MESES: ["ACCESS_KEEP"], GUARDA_DOCUMENTOS_MESES: ["PAPERS_KEEP"], GUARDA_CONTRATO_MESES: ["CONTRACT_KEEP"], SEGURO_ANTES_H: ["COVER_BEFORE"], SEGURO_DEPOIS_H: ["COVER_AFTER"],
  ADICIONAIS: ["BONUS"], NOTAS_MINIMAS: ["MIN_RATING"], FALTA_DESFAZER_H: ["UNDO_ABSENCE"], SAIDA_ATE_MIN: ["CHECKOUT_UNTIL", emHoras],
};
const traduzir = (valores) => ({ ...Object.fromEntries(Object.entries(NOMES).map(([regra, [nome, conta = igual]]) => [nome, conta(valores[regra])])), ROLES: (valores.FUNCOES ?? []).map(({ nome, ativa }) => ({ name: nome, inactive: ativa === false })) });
/** As exceções de uma função com os nomes da tela. A taxa só vai para a empresa: em qualquer outro lugar, ela sai. */
export const excecoesNaTela = (regras = {}, publico) => Object.fromEntries(Object.entries(regras).filter(([r]) => NOMES[r] && (publico === "empresa" || r !== "TAXA_MISSAO_PCT")).map(([r, v]) => { const [nome, conta = igual] = NOMES[r]; return [nome, conta(v)]; }));
/** Uma função como a tela lê. A exceção da taxa só vai para a empresa. */
export function funcaoNaTela(f, publico) {
  const rules = excecoesNaTela(f.regras, publico);
  return {
    id: f.id, name: f.nome, rate: f.centavos / 100, ...(f.curso && { training: true }), ...(f.conquista && { seal: f.conquista }), ...(f.ativa === false && { inactive: true }), ...(f.nota && { rating: f.nota }), ...(f.texto && { text: f.texto }),
    ...(Object.keys(rules).length && { rules }),
  };
}
/** As que só mudam de nome entre a API e a tela. A que só a equipe vê fica de fora; as partes ligadas entram, porque a tela precisa delas. */
export const MAIS = {
  PIX_HOURS: "FATURA_PIX_H", SLIP_DAYS: "BOLETO_DIAS", PAID_NOTICE_DAYS: "PAGAMENTO_INFORMADO_DIAS", BILL_WARN_DAYS: "FATURA_AVISA_DIAS",
  BILL_GRACE_DAYS: "FATURA_LIBERADA_DIAS", TOPUP: "RECARGAS_PRONTAS", TOPUP_SHOWN_DAYS: "RECARGA_NA_TELA_DIAS", TOPUP_PROOF: "RECARGA_COMPROVANTE", RATE_ASK_DAYS: "NOTA_NO_INICIO_DIAS", LIMIT_WARN: "LIMITE_AVISO_PCT", NIGHT_FROM: "MADRUGADA_DE_H",
  NIGHT_TO: "MADRUGADA_ATE_H", NIGHT_BONUS: "ADICIONAL_NOITE_PCT", SUNDAY_BONUS: "ADICIONAL_DOMINGO_PCT", OPTIONAL_BONUS: "ADICIONAL_FACULTATIVO_PCT",
  HOLIDAY_BONUS: "ADICIONAL_FERIADO_PCT", SEAT_WARN: "VAGA_VAZIA_H", DELAYS: "ATRASOS", WEIGHT_RATING: "PESO_NOTA", WEIGHT_PRESENCE: "PESO_PRESENCA",
  WEIGHT_DONE: "PESO_EXPERIENCIA", VETERAN: "EXPERIENCIA_MISSOES", SCORE_FOR: "PONTUACAO_VALE", TRUST_RATING: "SELO_CONFIANCA_NOTA", TRUST_DONE: "SELO_CONFIANCA_MISSOES",
  PUNCTUAL_RATE: "SELO_PONTUAL_PCT", PUNCTUAL_DONE: "SELO_PONTUAL_MISSOES", GOAL_DONE: "META_MISSOES", GOAL_ROLES: "META_FUNCOES", GOAL_PAYOUTS: "META_PIX",
  GOAL_RATING: "META_NOTA", GOAL_FIVES: "META_CINCO", GOAL_COURSES: "META_CURSOS", COVER_BEFORE: "SEGURO_ANTES_H", COVER_AFTER: "SEGURO_DEPOIS_H",
  ACCESS_KEEP: "GUARDA_ACESSO_MESES", PAPERS_KEEP: "GUARDA_DOCUMENTOS_MESES", CONTRACT_KEEP: "GUARDA_CONTRATO_MESES", FILE_MB: "ARQUIVO_MB", ATTACH_MB: "ANEXO_MB", ATTACH_EACH: "ANEXOS_POR_MENSAGEM", COURSE_VIDEO_WHOLE: "CURSO_VIDEO_INTEIRO", DRAFT_DAYS: "RASCUNHO_DIAS", LIFE: "VIDA_LIGADA", COMMUNITY: "COMUNIDADE_LIGADA", SHIRT: "CAMISETA_LIGADA", SHIRT_PRICE: "CAMISETA_VALOR", SHIRT_DELIVERY: "CAMISETA_ENTREGA", SHIRT_DAYS_FROM: "CAMISETA_PRAZO_DE", SHIRT_DAYS_TO: "CAMISETA_PRAZO_ATE", SHIRT_REQUIRED: "CAMISETA_OBRIGATORIA", PLACE: "LOCALIZACAO_LIGADA", PLACE_REQUIRED: "LOCALIZACAO_OBRIGATORIA", PLACE_EVERY: "LOCALIZACAO_CADA_MIN", PLACE_KEEP: "LOCALIZACAO_GUARDA_DIAS", SHIRT_TO_BOOK: "CAMISETA_NA_RESERVA", PAUSE_NO_ADVANCE: "SUSPENSAO_SEM_ANTECIPAR", INSURANCE: "SEGURO_LIGADO",
  COURSES: "CURSOS_LIGADOS", CLASSES: "TURMAS_LIGADAS", ADVANCE: "ANTECIPACAO_LIGADA",
};
/** Todas com os nomes da tela, para o histórico e para uma versão antiga. NOMES fica só com as que entram nas frases e no resumo dos termos. */
const NA_TELA = {
  ...Object.fromEntries(Object.entries(MAIS).map(([nome, regra]) => [regra, [nome]])), ...NOMES,
  PRIMEIRA_PONTUACAO: ["FIRST_SCORE"], PERTO_KM: ["NEAR_KM"], ANTECIPACAO_ATE_H: ["ADVANCE_UNTIL"], ANTECIPACAO_DIAS_UTEIS: ["ADVANCE_DAYS"], CARTEIRA_ANALISE_DIAS: ["PROOF_DAYS"],
  TURMA_CANCELA_ATE_H: ["CLASS_CANCEL_UNTIL"], RECARGA_MAX: ["TOPUP_MAX"], RECARGA_DIAS: ["TOPUP_DAYS"], CONVITE_DIAS: ["INVITE_DAYS"],
};
/** [{ regra, antes, depois }] de uma versão, com os nomes da tela. Quem chama já tirou o que este público não vê. */
export const mudouNaTela = (mudancas) => mudancas.filter((m) => NA_TELA[m.regra]).map(({ regra, antes, depois }) => { const [nome, conta = igual] = NA_TELA[regra]; return { regra: nome, antes: conta(antes), depois: conta(depois) }; });
/** Os valores de uma versão com os nomes de lib/rules.js, para a tela mostrar o que já existe com a regra da época. `pode` diz se este público vê a regra. */
export const valoresNaTela = (valores, publico, pode) => ({
  ...Object.fromEntries(Object.entries(NA_TELA).filter(([regra]) => pode(regra)).map(([regra, [nome, conta = igual]]) => [nome, conta(valores[regra])])),
  ROLES: valores.FUNCOES.map((f) => funcaoNaTela(f, publico)),
});
/** As frases com os números daquelas regras. A taxa só entra nas da empresa. dados: { contatos, empresa, privacidade } do painel. */
export function frasesDe(valores, publico, dados) {
  const { COMPANY_FEE, FEE_FROM, ...comuns } = traduzir(valores);
  return frases(publico === "empresa" ? { ...comuns, COMPANY_FEE, FEE_FROM } : comuns, dados);
}
/** As dúvidas sem as perguntas de parte desligada. As {chaves} continuam lá. */
export const duvidasLigadas = (perguntas, valores) => duvidasDe(perguntas, traduzir(valores));
/** Linha de `regras_versoes` como o texto entende: { versao, em, mudou }. */
export const emTexto = ({ versao, em, mudancas }) => ({ versao, em, mudou: mudancas.filter((m) => NOMES[m.regra]).map(({ regra, antes, depois }) => { const [nome, conta = igual] = NOMES[regra]; return { regra: nome, antes: conta(antes), depois: conta(depois) }; }) });
