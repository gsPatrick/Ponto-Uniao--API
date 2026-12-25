import { z } from "zod";
import { texto } from "../../utils/campos.js";
import { MOTIVOS_FALTA } from "./suspensao.constants.js";

// `on` vem na tela, mas quem diz o dia é o servidor.
export const justificar = { body: z.strictObject({ reason: z.enum(MOTIVOS_FALTA, "Escolha um motivo."), text: texto(400).default(""), on: z.string().max(10).optional() }) };
