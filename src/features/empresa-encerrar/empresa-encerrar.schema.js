import { z } from "zod";
import { id, senhaAtual, texto } from "../../utils/campos.js";

const PALAVRA = "ENCERRAR";
const params = z.object({ id });
export const pedir = { body: z.strictObject({
  senha: senhaAtual, confirmacao: z.string(`Para confirmar, escreva ${PALAVRA}.`).max(20).refine((v) => v.trim().toUpperCase() === PALAVRA, `Para confirmar, escreva ${PALAVRA}.`),
}) };
export const porId = { params };
export const equipePedir = { params, body: z.strictObject({ motivo: texto(400).min(10, "Explique em pelo menos 10 letras.") }) };
export const devolucao = { params, body: z.strictObject({ valor: z.number("Diga o valor devolvido.").positive().max(1e8), comprovante: texto(120).min(3, "Diga como o dinheiro voltou. Exemplo: o número do Pix.") }) };
