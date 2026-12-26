/** Formatos para as rotas da equipe. */
import { z } from "zod";
import { NOTA_MIN } from "../../config/conteudo/recusas.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

const nota = texto(1000).min(NOTA_MIN, `Explique para a equipe em pelo menos ${NOTA_MIN} letras.`);
export const listarAlertas = { query: z.object({ situacao: z.enum(["aberto", "confirmado", "limpo", "decididos"]).optional(), conta: id.optional(), ...partes() }) };
export const decidirAlerta = { params: z.object({ id }), body: z.discriminatedUnion("decisao", [
  z.strictObject({ decisao: z.literal("confirmar"), nota }),
  z.strictObject({ decisao: z.literal("limpar"), nota, aceitar: z.boolean().default(false), funcoes: z.array(z.string().max(60)).min(1).max(60).optional() }),
]) };
