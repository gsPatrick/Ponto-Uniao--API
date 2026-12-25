/** Até onde a equipe pode mexer em cada regra. O que cada uma faz está em config/regras.js. */
import { z } from "zod";

const br = (n) => n.toLocaleString("pt-BR");
/** Os limites que a tela mostra são os mesmos que a API confere. `passo` 1 é número inteiro. */
export const LIMITES = {
  TAXA_MISSAO_PCT: { min: 0, max: 50, passo: 0.01 }, REPASSE_DIA_SEMANA: { min: 0, max: 6, passo: 1 },
  TAXA_ANTECIPACAO_PCT: { min: 0, max: 20, passo: 0.01 }, ANTECIPACAO_DIAS_UTEIS: { min: 0, max: 10, passo: 1 }, ANTECIPACAO_ATE_H: { min: 1, max: 23, passo: 1 },
  RECARGA_MIN: { min: 1, max: 10_000, passo: 1 }, RECARGA_MAX: { min: 100, max: 10_000_000, passo: 1 }, RECARGA_DIAS: { min: 1, max: 30, passo: 1 }, SALDO_BAIXO: { min: 0, max: 1_000_000, passo: 1 },
  FATURA_LIGADA: { opcoes: [false, true] }, FRAUDE_BLOQUEIA_CONTA: { opcoes: [true, false] }, FRAUDE_BLOQUEIA_EMPRESA: { opcoes: [true, false] }, PROCURADOR_PRECISA_PROCURACAO: { opcoes: [true, false] }, VERIFICACAO_ENTRA_TURMA: { opcoes: [true, false] }, FATURA_VENCE_DIA: { min: 1, max: 28, passo: 1 }, FATURA_BLOQUEIA_DIAS: { min: 0, max: 90, passo: 1 },
  // 0 desliga: no limite de seguidas, vale qualquer quantidade; em quem não confirma, só perde o lugar.
  SEGUIDAS_MAX: { min: 0, max: 30, passo: 1, desliga: 0 }, SEGUIDAS_ESCOPO: { opcoes: ["unidade", "empresa"] }, SEGUIDAS_PAUSA_DIAS: { min: 1, max: 30, passo: 1 }, RESERVA_DIAS: { min: 1, max: 90, passo: 1 },
  CONFIRMA_DE_H: { min: 2, max: 72, passo: 1 }, CONFIRMA_ATE_H: { min: 1, max: 48, passo: 1 }, CANCELA_ATE_H: { min: 0, max: 72, passo: 1 },
  SUSPENSAO_DIAS: { lista: true, itens: 6, min: 1, max: 90, passo: 1 }, FALTAS_JANELA_DIAS: { min: 1, max: 365, passo: 1 }, FALTA_DESFAZER_H: { min: 1, max: 168, passo: 1 }, SUSPENSAO_SEM_CONFIRMAR_H: { min: 0, max: 720, passo: 1, desliga: 0 },
  ENTRADA_ANTES_MIN: { min: 0, max: 180, passo: 1 }, SAIDA_ATE_MIN: { min: 5, max: 180, passo: 1 }, TOLERANCIA_MIN: { min: 0, max: 60, passo: 1 }, EXTRA_MAX_H: { min: 0.5, max: 6, passo: 0.5 },
  HORAS_MIN: { min: 0.5, max: 12, passo: 0.5 }, HORAS_MAX: { min: 1, max: 12, passo: 0.5 }, VAGAS_MAX: { min: 1, max: 200, passo: 1 }, MESES_A_FRENTE: { min: 1, max: 12, passo: 1 },
  // 20 e 50 são os que a tela sugere à noite, no domingo e em feriado.
  ADICIONAIS: { lista: true, crescente: true, itens: 12, min: 0, max: 200, passo: 1, mantem: [0, 20, 50] }, NOTAS_MINIMAS: { lista: true, crescente: true, itens: 6, min: 0, max: 5, passo: 0.1, mantem: [0] },
  PRIMEIRA_PONTUACAO: { min: 0, max: 100, passo: 1 }, PERTO_KM: { min: 1, max: 200, passo: 1 }, CARTEIRA_ANALISE_DIAS: { min: 1, max: 30, passo: 1 }, TURMA_LUGARES: { min: 1, max: 500, passo: 1 }, TURMA_CANCELA_ATE_H: { min: 0, max: 168, passo: 1 }, CONVITE_DIAS: { min: 1, max: 30, passo: 1 }, CHAVE_PIX_RECENTE_DIAS: { min: 0, max: 90, passo: 1 },
};
const MANTEM = { ADICIONAIS: "Mantenha 0, 20 e 50: a tela sugere esses adicionais.", NOTAS_MINIMAS: "Mantenha o 0, que é sem nota mínima." };
/** 1,85 é múltiplo de 0,01, mas a conta com vírgula erra por um fio. Nas taxas, compara o número escrito com duas casas: com três, o código e o banco arredondariam diferente. */
const noPasso = (passo) => (v) => (passo === 0.01 ? Number(v.toFixed(2)) === v : Math.abs(v / passo - Math.round(v / passo)) < 1e-6);
const textoDoPasso = (passo) => (passo === 1 ? "Use um número inteiro." : passo === 0.01 ? "Use até duas casas depois da vírgula." : `Use de ${br(passo)} em ${br(passo)}.`);
const numero = ({ min, max, passo }) => z.number("Digite um número.").min(min, `O mínimo é ${br(min)}.`).max(max, `O máximo é ${br(max)}.`).refine(noPasso(passo), textoDoPasso(passo));
function esquema(regra, l) {
  if (l.opcoes) return z.union(l.opcoes.map((o) => z.literal(o)), "Escolha uma das opções.");
  if (!l.lista) return numero(l);
  let lista = z.array(numero(l), "Preencha a lista.").min(1, "Deixe pelo menos um valor.").max(l.itens, `Use até ${l.itens} valores.`);
  if (l.crescente) lista = lista.refine((v) => v.every((n, i) => !i || n > v[i - 1]), "Coloque do menor para o maior, sem repetir.");
  return l.mantem ? lista.refine((v) => l.mantem.every((n) => v.includes(n)), MANTEM[regra]) : lista;
}
const campos = Object.fromEntries(Object.entries(LIMITES).map(([regra, l]) => [regra, esquema(regra, l)]));
/** Só as regras que mudam. O que falta continua como está. */
export const REGRAS = z.strictObject(campos).partial();

/** O que só dá para conferir olhando as regras todas juntas. Devolve { campo, texto } ou null. */
export function erroEntreRegras(r) {
  if (r.CONFIRMA_ATE_H >= r.CONFIRMA_DE_H) return { campo: "CONFIRMA_ATE_H", texto: "A confirmação precisa abrir antes de fechar." };
  if (r.HORAS_MIN > r.HORAS_MAX) return { campo: "HORAS_MIN", texto: "O mínimo de horas passou do máximo." };
  if (r.RECARGA_MIN > r.RECARGA_MAX) return { campo: "RECARGA_MIN", texto: "A recarga mínima passou da máxima." };
  return null;
}
