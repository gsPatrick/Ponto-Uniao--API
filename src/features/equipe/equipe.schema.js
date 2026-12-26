import { z } from "zod";
import { ETAPAS, PAPEIS_ARQUIVO } from "../cadastro/cadastro.constants.js";
import { id, texto } from "../../utils/campos.js";

export const listar = { query: z.object({ situacao: z.enum(["analise", "revisao", "recusado", "corrigir", "aprovado", "decididos"]).default("analise"), busca: texto(80).default(""), limite: z.coerce.number().int().min(1).max(100).default(20), pagina: z.coerce.number().int().min(1).default(1), cursor: z.coerce.number().int().min(1).optional() }).transform(({ cursor, ...q }) => (cursor ? { ...q, pagina: cursor } : q)) }; // `cursor`: o `proximo` das outras listas
export const porConta = { params: z.object({ id }) };
/** Arquivo para trocar ou etapa para rever. */
const FIXOS = new Set([...Object.values(PAPEIS_ARQUIVO), ...Object.values(ETAPAS)].flat());
const item = z.string().refine((v) => FIXOS.has(v) || /^doc:[a-z0-9-]{1,40}$/.test(v), "Este item não faz parte do cadastro."); // `doc:`: documento criado no painel
const motivo = texto(400).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.");
export const decidir = { ...porConta, body: z.discriminatedUnion("decisao", [
  z.strictObject({ decisao: z.literal("aprovar") }),
  z.strictObject({ decisao: z.literal("corrigir"), motivo, corrigir: z.array(item).min(1, "Diga o que precisa ser corrigido.").max(10), motivos: z.record(item, texto(200).min(1)).optional() }),
  z.strictObject({ decisao: z.literal("recusar"), motivo }),
]) };
