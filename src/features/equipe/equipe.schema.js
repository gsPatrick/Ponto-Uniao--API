import { z } from "zod";
import { ETAPAS, PAPEIS_ARQUIVO } from "../cadastro/cadastro.constants.js";
import { id, texto } from "../../utils/campos.js";

export const listar = { query: z.object({ situacao: z.enum(["analise", "revisao", "recusado", "corrigir", "aprovado"]).default("analise"), limite: z.coerce.number().int().min(1).max(100).default(20), pagina: z.coerce.number().int().min(1).default(1) }) };
export const porConta = { params: z.object({ id }) };
/** Arquivo para trocar ou etapa para rever. */
const item = z.enum([...new Set([...Object.values(PAPEIS_ARQUIVO), ...Object.values(ETAPAS)].flat())]);
const motivo = texto(400).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.");
export const decidir = { ...porConta, body: z.discriminatedUnion("decisao", [
  z.strictObject({ decisao: z.literal("aprovar") }),
  z.strictObject({ decisao: z.literal("corrigir"), motivo, corrigir: z.array(item).min(1, "Diga o que precisa ser corrigido.").max(10), motivos: z.partialRecord(item, texto(200).min(1)).optional() }),
  z.strictObject({ decisao: z.literal("recusar"), motivo }),
]) };
