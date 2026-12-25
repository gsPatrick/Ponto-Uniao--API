/** Até onde a equipe pode mexer em cada regra. O que cada uma faz está em config/regras.js. */
import { z } from "zod";

const inteiro = (min, max) => z.number().int().min(min, `O mínimo é ${min}.`).max(max, `O máximo é ${max}.`);
const crescente = (l) => l.every((v, i) => !i || v > l[i - 1]);
const lista = (item, max) => z.array(item).min(1).max(max).refine(crescente, "Coloque do menor para o maior, sem repetir.");

export const REGRAS = z.strictObject({
  CONFIRMA_DE_H: inteiro(2, 72), CONFIRMA_ATE_H: inteiro(1, 48), CANCELA_ATE_H: inteiro(0, 72),
  ENTRADA_ANTES_MIN: inteiro(0, 180), TOLERANCIA_MIN: inteiro(0, 60),
  SUSPENSAO_DIAS: z.array(inteiro(1, 90)).min(1).max(6), FALTAS_JANELA_DIAS: inteiro(1, 365),
  EXTRA_MAX_H: z.number().min(0.5).max(6).multipleOf(0.5),
  // 20 e 50 são os que a tela sugere à noite, no domingo e em feriado.
  ADICIONAIS: lista(inteiro(0, 200), 12).refine((l) => [0, 20, 50].every((n) => l.includes(n)), "Mantenha 0, 20 e 50: a tela sugere esses adicionais."),
  NOTAS_MINIMAS: lista(z.number().min(0).max(5), 6).refine((l) => l[0] === 0, "Mantenha o 0, que é sem nota mínima."),
  HORAS_MIN: z.number().min(0.5).max(12).multipleOf(0.5), HORAS_MAX: z.number().min(1).max(12).multipleOf(0.5), VAGAS_MAX: inteiro(1, 200), MESES_A_FRENTE: inteiro(1, 12),
  PRIMEIRA_PONTUACAO: inteiro(0, 100), TAXA_ANTECIPACAO_CENTAVOS: inteiro(0, 5000), TAXA_MISSAO_PCT: z.number().min(0).max(50),
  FATURA_VENCE_DIA: inteiro(1, 28), FATURA_BLOQUEIA_DIAS: inteiro(0, 90), RECARGA_MIN: inteiro(1, 10_000), RECARGA_MAX: inteiro(100, 10_000_000),
}).refine((r) => r.CONFIRMA_ATE_H < r.CONFIRMA_DE_H, { message: "A confirmação precisa abrir antes de fechar.", path: ["CONFIRMA_ATE_H"] })
  .refine((r) => r.HORAS_MIN <= r.HORAS_MAX, { message: "O mínimo de horas passou do máximo.", path: ["HORAS_MIN"] })
  .refine((r) => r.RECARGA_MIN <= r.RECARGA_MAX, { message: "A recarga mínima passou da máxima.", path: ["RECARGA_MIN"] });

/** Regra escrita em texto que as pessoas leem ou aceitaram: mudou uma, o texto precisa acompanhar. */
export const CITADAS = {
  CONFIRMA_DE_H: ["termos", "conta-propria"], CONFIRMA_ATE_H: ["termos", "conta-propria", "duvidas"], CANCELA_ATE_H: ["termos", "duvidas"],
  TOLERANCIA_MIN: ["termos"], SUSPENSAO_DIAS: ["termos"], EXTRA_MAX_H: ["termos", "conta-propria"],
};
