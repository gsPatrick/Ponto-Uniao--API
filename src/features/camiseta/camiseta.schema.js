import { z } from "zod";
import { TAMANHOS } from "../../config/conteudo/camiseta.js";
export const pedir = { body: z.strictObject({ tamanho: z.enum(TAMANHOS, "Escolha um tamanho."), modo: z.enum(["retirada", "entrega"], "Escolha como prefere receber.") }) };
