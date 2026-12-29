import { z } from "zod";
import { funcaoId, id } from "../../utils/campos.js";

const sim = z.enum(["true", "false"]).transform((v) => v === "true");
/** "caixa,limpeza". Vazio quer dizer todas, mesmo que haja filtro salvo. */
const lista = (item, max) => z.string().max(2500).transform((v) => v.split(",").filter(Boolean)).pipe(z.array(item).max(max));
const opcoes = (valores) => lista(z.enum(valores), valores.length);
export const pagina = { limite: z.coerce.number().int().min(1).max(100).default(12), cursor: z.string().max(300).optional() };

export const listar = { query: z.strictObject({
  ...pagina,
  dia: z.iso.date("Dia inválido.").optional(),
  funcoes: lista(funcaoId, 60).optional(), distancia: z.enum(["1", "2", "5", "10", "20", "30", "60", "todas"]).optional(), minimo: z.coerce.number().min(0).max(100000).optional(),
  dias: opcoes(["0", "1", "2", "3", "4", "5", "6"]).optional(), periodos: opcoes(["manha", "tarde", "noite"]).optional(), liberadas: sim.optional(),
  busca: z.string().trim().max(80).optional(), lotadas: sim.optional(), ordem: z.enum(["perto", "valor", "cedo"]).optional(),
  filtros: z.enum(["salvos", "nenhum"]).default("salvos"),
}) };
export const historico = { query: z.strictObject({ ...pagina, pagas: sim.optional() }) };
export const porId = { params: z.object({ id }) };
