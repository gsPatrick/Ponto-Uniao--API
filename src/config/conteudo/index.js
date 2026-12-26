/** O conteúdo como GET /v1/config entrega. EDITAVEL são os valores iniciais do que a equipe troca: o que vale está em `conteudos_versoes`. Mudou um inicial aqui? Grave com `trocarInicial`, em uma migração nova. */
import { BLOQUEIO } from "./bloqueio.js";
import { ativas, FUNCOES, FUNCOES_PADRAO } from "../funcoes.js";
import * as r from "../regras.js";
import { APLICATIVO, ASSUNTOS, EMERGENCIA, NOVIDADES, SITUACOES } from "./ajuda.js";
import { TEXTOS_AVISO } from "./avisos.js";
import { CAMISETA } from "./camiseta.js";
import { conquistas, GRUPOS, selos } from "./conquistas.js";
import { COMUNIDADE, comunidadeNaTela } from "./comunidade.js";
import { CONTATOS, EMPRESA, PRIVACIDADE, REMETENTE } from "./contatos.js";
import TRAININGS from "./cursos.js";
import TIPS, { REACTIONS, SUBJECTS } from "./dicas.js";
import { documentosNaTela, ESTADOS_DOCUMENTO } from "./documentos.js";
import QUESTIONS from "./duvidas.js";
import { TEXTOS_EMAIL } from "./emails.js";
import { feriados } from "./feriados.js";
import contaPropria from "./legal-conta-propria.js";
import { LEGAL_CHANGES, LEGAL_DATE, LEGAL_LINKS } from "./legal-meta.js";
import privacidade from "./legal-privacidade.js";
import termos from "./legal-termos.js";
import { LIMITES, LISTAS_INICIAIS, listasNaTela, pedidosNaTela } from "./listas.js";
import { excecoesNaTela } from "./regras-em-texto.js";
import { LUGARES_SEGURO, SEGURO } from "./seguro.js";
import { PAPEIS } from "./papeis.js";
import { PHRASES, VERSES } from "./textos-vida.js";

export const TEXTOS_LEGAIS = { termos, privacidade, "conta-propria": contaPropria };
export const EDITAVEL = {
  cursos: TRAININGS.map((t) => ({ minutes: 3, ...t })), dicas: TIPS, frases: PHRASES, versiculos: VERSES, assuntos: ASSUNTOS, novidades: NOVIDADES,
  duvidas: QUESTIONS, emergencia: EMERGENCIA, seguro: SEGURO, camiseta: { local: CAMISETA.local, etapas: CAMISETA.etapas },
  contatos: CONTATOS, empresa: EMPRESA, papeis: PAPEIS, privacidade: PRIVACIDADE, remetente: REMETENTE, emails: TEXTOS_EMAIL, avisos: TEXTOS_AVISO,
  comunidade: COMUNIDADE, ...LISTAS_INICIAIS, limites: LIMITES, situacoes: SITUACOES, bloqueio: BLOQUEIO,
  funcoes: FUNCOES_PADRAO, regras: r.REGRAS_PADRAO, legal: { versao: r.VERSAO_LEGAL, data: LEGAL_DATE, minuta: true, mudancas: LEGAL_CHANGES, textos: TEXTOS_LEGAIS },
};

/** As que só mudam de nome entre a API e a tela. A que só a equipe vê fica de fora; as partes ligadas entram, porque a tela precisa delas. */
const MAIS = {
  PIX_HOURS: "FATURA_PIX_H", SLIP_DAYS: "BOLETO_DIAS", PAID_NOTICE_DAYS: "PAGAMENTO_INFORMADO_DIAS", BILL_WARN_DAYS: "FATURA_AVISA_DIAS",
  BILL_GRACE_DAYS: "FATURA_LIBERADA_DIAS", TOPUP: "RECARGAS_PRONTAS", TOPUP_SHOWN_DAYS: "RECARGA_NA_TELA_DIAS", LIMIT_WARN: "LIMITE_AVISO_PCT", NIGHT_FROM: "MADRUGADA_DE_H",
  NIGHT_TO: "MADRUGADA_ATE_H", NIGHT_BONUS: "ADICIONAL_NOITE_PCT", SUNDAY_BONUS: "ADICIONAL_DOMINGO_PCT", OPTIONAL_BONUS: "ADICIONAL_FACULTATIVO_PCT",
  HOLIDAY_BONUS: "ADICIONAL_FERIADO_PCT", SEAT_WARN: "VAGA_VAZIA_H", DELAYS: "ATRASOS", WEIGHT_RATING: "PESO_NOTA", WEIGHT_PRESENCE: "PESO_PRESENCA",
  WEIGHT_DONE: "PESO_EXPERIENCIA", VETERAN: "EXPERIENCIA_MISSOES", SCORE_FOR: "PONTUACAO_VALE", TRUST_RATING: "SELO_CONFIANCA_NOTA", TRUST_DONE: "SELO_CONFIANCA_MISSOES",
  PUNCTUAL_RATE: "SELO_PONTUAL_PCT", PUNCTUAL_DONE: "SELO_PONTUAL_MISSOES", GOAL_DONE: "META_MISSOES", GOAL_ROLES: "META_FUNCOES", GOAL_PAYOUTS: "META_PIX",
  GOAL_RATING: "META_NOTA", GOAL_FIVES: "META_CINCO", GOAL_COURSES: "META_CURSOS", COVER_BEFORE: "SEGURO_ANTES_H", COVER_AFTER: "SEGURO_DEPOIS_H",
  ACCESS_KEEP: "GUARDA_ACESSO_MESES", DRAFT_DAYS: "RASCUNHO_DIAS", LIFE: "VIDA_LIGADA", COMMUNITY: "COMUNIDADE_LIGADA", SHIRT: "CAMISETA_LIGADA", INSURANCE: "SEGURO_LIGADO",
  COURSES: "CURSOS_LIGADOS", CLASSES: "TURMAS_LIGADAS", ADVANCE: "ANTECIPACAO_LIGADA",
};
const outras = () => Object.fromEntries(Object.entries(MAIS).map(([nome, qual]) => [nome, r.regra[qual]]));
/** Mesmos nomes de lib/rules.js e lib/bills.js: o front lê sem traduzir. */
const regras = (listas) => ({ ...outras(), COVER: r.regra.SEGURO_ANTES_H,
  CONFIRM_FROM: r.CONFIRMA_DE_H, CONFIRM_UNTIL: r.CONFIRMA_ATE_H, CANCEL_UNTIL: r.CANCELA_ATE_H, CHECKIN_FROM: r.ENTRADA_ANTES_MIN / 60, CHECKOUT_UNTIL: r.SAIDA_ATE_MIN / 60, TOLERANCE: r.TOLERANCIA_MIN / 60,
  PAUSE_DAYS: r.SUSPENSAO_DIAS, PAUSE_UNCONFIRMED: r.SUSPENSAO_SEM_CONFIRMAR_H, BOOK_AHEAD: r.RESERVA_DIAS, ROW_MAX: r.SEGUIDAS_MAX, ROW_REST: r.SEGUIDAS_PAUSA_DIAS, ABSENCE_WINDOW: r.FALTAS_JANELA_DIAS, UNDO_ABSENCE: r.FALTA_DESFAZER_H, FIRST_SCORE: r.PRIMEIRA_PONTUACAO, NEAR_KM: r.PERTO_KM, EXTRA_MAX: r.EXTRA_MAX_H,
  BONUS: r.ADICIONAIS, MIN_RATING: r.NOTAS_MINIMAS, PERKS: listas.opcoes.oferece, SEALS: selos(), DENIED: listas.motivos.entradaNegada,
  DUE_DAY: r.FATURA_VENCE_DIA, TOPUP_MIN: r.RECARGA_MIN, TOPUP_MAX: r.RECARGA_MAX,
  HOURS_MIN: r.HORAS_MIN, HOURS_MAX: r.HORAS_MAX, SEATS_MAX: r.VAGAS_MAX, ADVANCE_FEE: r.TAXA_ANTECIPACAO_PCT, ADVANCE_UNTIL: r.ANTECIPACAO_ATE_H, PROOF_DAYS: r.CARTEIRA_ANALISE_DIAS, ADVANCE_DAYS: r.ANTECIPACAO_DIAS_UTEIS, PAYOUT_DAY: r.REPASSE_DIA_SEMANA, ROW_SCOPE: r.SEGUIDAS_ESCOPO, MONTHS_AHEAD: r.MESES_A_FRENTE, RATE_KIND: r.VALOR_HORA_TIPO, RATE_MIN: r.VALOR_HORA_PISO, RATE_MAX: r.VALOR_HORA_TETO, INVITE_DAYS: r.CONVITE_DIAS, CLASS_CANCEL_UNTIL: r.TURMA_CANCELA_ATE_H, LATE: r.ATRASOS,
});
/** Este conteúdo é público: a exceção da taxa não entra, nem para dizer que existe. */
const comRegras = (f) => { const rules = excecoesNaTela(f.regras); return Object.keys(rules).length ? { rules } : {}; };
/** `e` é o conteúdo editável já com as trocas da equipe. */
export const montar = (e, ano) => ({
  aplicativo: APLICATIVO,
  funcoes: FUNCOES.map((f) => ({ id: f.id, name: f.nome, rate: f.centavos / 100, ...(f.curso && { training: true }), ...(f.conquista && { seal: f.conquista }), ...(f.ativa === false && { inactive: true }), ...(f.nota && { rating: f.nota }), ...(f.texto && { text: f.texto }), ...comRegras(f) })),
  regras: regras(listasNaTela(e)), cursos: e.cursos, presenciais: [], /* as turmas têm lugares e inscrição: saem em GET /v1/cursos */ feriados: feriados(ano), conquistas: { grupos: GRUPOS, itens: conquistas(ativas().length) }, ...listasNaTela(e),
  comunidade: { assuntos: SUBJECTS, reacoes: REACTIONS, dicas: e.dicas, ...comunidadeNaTela(e.comunidade) }, vida: { frases: e.frases, versiculos: e.versiculos },
  suporte: { assuntos: e.assuntos, situacoes: e.situacoes, emergencia: e.emergencia }, novidades: e.novidades, duvidas: e.duvidas,
  documentos: { ...documentosNaTela(e.documentos), estados: ESTADOS_DOCUMENTO }, lgpd: { pedidos: pedidosNaTela(e.lgpd) },
  legal: { ...e.legal, links: LEGAL_LINKS },
  seguro: { ...e.seguro, horas: r.regra.SEGURO_ANTES_H, depois: r.regra.SEGURO_DEPOIS_H, lugares: LUGARES_SEGURO }, camiseta: { ...CAMISETA, ...e.camiseta },
  // `remetente`, `emails`, `recusas`, `motivosDaEquipe` e os textos de `avisos` ficam de fora: esta resposta é pública. Os canais de cada aviso entram em conteudo-atual.service.js.
  contatos: e.contatos, empresa: e.empresa, papeis: e.papeis, privacidade: e.privacidade,
});
