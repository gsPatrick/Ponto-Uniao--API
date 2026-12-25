import { z } from "zod";
import { PEDIDOS_LGPD } from "../../config/conteudo/ajuda.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

export const listar = { query: z.object(partes()) };
export const pedir = { body: z.strictObject({ tipo: z.enum(PEDIDOS_LGPD.map((p) => p.id), "Escolha o que você quer."), texto: texto(500).default("") }) };
export const porId = { params: z.object({ id }) };
