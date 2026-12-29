import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
/** A lista de tamanhos é da equipe: quem confere se ele existe é o service. */
export const pedir = { body: z.strictObject({ tamanho: texto(60).min(1, "Escolha um tamanho."), modo: z.enum(["retirada", "entrega"], "Escolha como prefere receber."),
  comprovante: id.optional(), total: z.number().min(0).max(100_000).optional() }) };

export const confirmarFoto = { body: z.strictObject({ arquivo: id }) };
