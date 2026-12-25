import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { diasEntre } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { partes } from "../../utils/paginar.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { GRUPOS } from "./registro.service.js";

const dia = z.iso.date("Data inválida.");
/** Sem datas, os últimos 30 dias, com hoje. */
export const ver = { query: z.object({ de: dia.optional(), ate: dia.optional() })
  .transform(({ de, ate = diaEm(agora()) }) => ({ ate, de: de ?? somarDias(ate, -29) }))
  .refine(({ de, ate }) => de <= ate, { message: "A data inicial passou da final.", path: ["de"] })
  .refine(({ de, ate }) => diasEntre(de, ate) <= 366, { message: "Escolha até um ano por vez.", path: ["de"] }) };
export const registro = { query: z.object({ grupo: z.enum(Object.keys(GRUPOS)).optional(), alvo: texto(60).optional(), quem: id.optional(), de: dia.optional(), ate: dia.optional(), busca: texto(80).default(""), ...partes(30) }) };
