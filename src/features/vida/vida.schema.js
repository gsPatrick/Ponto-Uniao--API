import { z } from "zod";
export const salvar = { body: z.strictObject({ tipo: z.enum(["frase", "versiculo", "nada"]), salvas: z.array(z.string().max(40)).max(300) }).partial() };
