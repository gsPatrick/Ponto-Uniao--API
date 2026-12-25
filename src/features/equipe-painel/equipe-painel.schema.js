import { z } from "zod";
import { diasEntre } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";

const dia = z.iso.date("Data inválida.");
/** Sem datas, os últimos 30 dias, com hoje. */
export const ver = { query: z.object({ de: dia.optional(), ate: dia.optional() })
  .transform(({ de, ate = diaEm(agora()) }) => ({ ate, de: de ?? somarDias(ate, -29) }))
  .refine(({ de, ate }) => de <= ate, { message: "A data inicial passou da final.", path: ["de"] })
  .refine(({ de, ate }) => diasEntre(de, ate) <= 366, { message: "Escolha até um ano por vez.", path: ["de"] }) };
