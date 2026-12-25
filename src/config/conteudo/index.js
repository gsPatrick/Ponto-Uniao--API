/** O conteúdo do código, montado como GET /v1/config entrega. A equipe troca só o que está em EDITAVEL. */
import { ativas, FUNCOES, FUNCOES_PADRAO } from "../funcoes.js";
import * as r from "../regras.js";
import { APLICATIVO, ASSUNTOS, EMERGENCIA, NOVIDADES, PEDIDOS_LGPD, PRAZO_LGPD_DIAS, SITUACOES, WHATSAPP } from "./ajuda.js";
import { CAMISETA } from "./camiseta.js";
import { conquistas, GRUPOS, SELOS } from "./conquistas.js";
import TRAININGS from "./cursos.js";
import TIPS, { REACTIONS, SUBJECTS } from "./dicas.js";
import { DOCUMENTOS, ESTADOS_DOCUMENTO } from "./documentos.js";
import QUESTIONS from "./duvidas.js";
import { feriados } from "./feriados.js";
import contaPropria from "./legal-conta-propria.js";
import { LEGAL_CHANGES, LEGAL_DATE, LEGAL_LINKS } from "./legal-meta.js";
import privacidade from "./legal-privacidade.js";
import termos from "./legal-termos.js";
import { MOTIVOS, OPCOES } from "./motivos.js";
import { COBERTURA_H, LUGARES_SEGURO, SEGURO } from "./seguro.js";
import { PHRASES, VERSES } from "./textos-vida.js";

export const TEXTOS_LEGAIS = { termos, privacidade, "conta-propria": contaPropria };
export const EDITAVEL = {
  cursos: TRAININGS.map((t) => ({ minutes: 3, ...t })), dicas: TIPS, frases: PHRASES, versiculos: VERSES, assuntos: ASSUNTOS, novidades: NOVIDADES,
  duvidas: QUESTIONS, emergencia: EMERGENCIA, whatsapp: WHATSAPP, seguro: SEGURO, localCamiseta: CAMISETA.local,
  funcoes: FUNCOES_PADRAO, regras: r.REGRAS_PADRAO, legal: { versao: r.VERSAO_LEGAL, data: LEGAL_DATE, mudancas: LEGAL_CHANGES, textos: TEXTOS_LEGAIS },
};
const NOMES_OFERECE = { refeicao: "Refeição", lanche: "Lanche", transporte: "Ajuda de transporte", estacionamento: "Estacionamento", armario: "Armário", uniforme: "Uniforme emprestado" };

/** Mesmos nomes de lib/rules.js e lib/bills.js: o front lê sem traduzir. */
const regras = () => ({
  CONFIRM_FROM: r.CONFIRMA_DE_H, CONFIRM_UNTIL: r.CONFIRMA_ATE_H, CANCEL_UNTIL: r.CANCELA_ATE_H, CHECKIN_FROM: r.ENTRADA_ANTES_MIN / 60, CHECKOUT_UNTIL: r.SAIDA_ATE_MIN / 60, TOLERANCE: r.TOLERANCIA_MIN / 60,
  PAUSE_DAYS: r.SUSPENSAO_DIAS, PAUSE_UNCONFIRMED: r.SUSPENSAO_SEM_CONFIRMAR_H, BOOK_AHEAD: r.RESERVA_DIAS, ROW_MAX: r.SEGUIDAS_MAX, ROW_REST: r.SEGUIDAS_PAUSA_DIAS, ABSENCE_WINDOW: r.FALTAS_JANELA_DIAS, UNDO_ABSENCE: r.FALTA_DESFAZER_H, COVER: COBERTURA_H, FIRST_SCORE: r.PRIMEIRA_PONTUACAO, NEAR_KM: r.PERTO_KM, EXTRA_MAX: r.EXTRA_MAX_H,
  BONUS: r.ADICIONAIS, MIN_RATING: r.NOTAS_MINIMAS, PERKS: r.OFERECE.map((id) => [id, NOMES_OFERECE[id]]), SEALS: SELOS, DENIED: MOTIVOS.entradaNegada,
  DUE_DAY: r.FATURA_VENCE_DIA, TOPUP: [200, 500, 1000, 5000], TOPUP_MIN: r.RECARGA_MIN, TOPUP_MAX: r.RECARGA_MAX,
  HOURS_MIN: r.HORAS_MIN, HOURS_MAX: r.HORAS_MAX, SEATS_MAX: r.VAGAS_MAX, ADVANCE_FEE: r.TAXA_ANTECIPACAO_PCT, ADVANCE_UNTIL: r.ANTECIPACAO_ATE_H, PROOF_DAYS: r.CARTEIRA_ANALISE_DIAS, ADVANCE_DAYS: r.ANTECIPACAO_DIAS_UTEIS, PAYOUT_DAY: r.REPASSE_DIA_SEMANA, ROW_SCOPE: r.SEGUIDAS_ESCOPO, MONTHS_AHEAD: r.MESES_A_FRENTE, INVITE_DAYS: r.CONVITE_DIAS, CLASS_CANCEL_UNTIL: r.TURMA_CANCELA_ATE_H, LATE: r.ATRASOS,
});
/** `e` é o conteúdo editável já com as trocas da equipe. */
export const montar = (e, ano) => ({
  aplicativo: APLICATIVO,
  funcoes: FUNCOES.map((f) => ({ id: f.id, name: f.nome, rate: f.centavos / 100, ...(f.curso && { training: true }), ...(f.conquista && { seal: f.conquista }), ...(f.ativa === false && { inactive: true }) })),
  regras: regras(), cursos: e.cursos, presenciais: [], /* as turmas têm lugares e inscrição: saem em GET /v1/cursos */ feriados: feriados(ano), conquistas: { grupos: GRUPOS, itens: conquistas(ativas().length) }, motivos: MOTIVOS, opcoes: OPCOES,
  comunidade: { assuntos: SUBJECTS, reacoes: REACTIONS, dicas: e.dicas }, vida: { frases: e.frases, versiculos: e.versiculos },
  suporte: { assuntos: e.assuntos, situacoes: SITUACOES, whatsapp: e.whatsapp, emergencia: e.emergencia }, novidades: e.novidades, duvidas: e.duvidas,
  documentos: { ...DOCUMENTOS, estados: ESTADOS_DOCUMENTO }, lgpd: { pedidos: PEDIDOS_LGPD, prazoDias: PRAZO_LGPD_DIAS },
  legal: { ...e.legal, links: LEGAL_LINKS },
  seguro: { ...e.seguro, horas: COBERTURA_H, lugares: LUGARES_SEGURO }, camiseta: { ...CAMISETA, local: e.localCamiseta },
});
