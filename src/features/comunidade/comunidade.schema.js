import { z } from "zod";
import { REACTIONS, SUBJECTS } from "../../config/conteudo/dicas.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { DICA_MAX, DICA_MIN } from "./comunidade.constants.js";

const ids = (lista) => lista.map(([valor]) => valor);
export const listar = { query: z.object({ assunto: z.enum(ids(SUBJECTS)).default("todas"), ...partes(50) }) };
export const reagir = { params: z.object({ id: z.string().max(40) }), body: z.strictObject({ reacao: z.enum(["", ...ids(REACTIONS)]).nullable() }) };
export const sugerir = { body: z.strictObject({ texto: texto(DICA_MAX).min(DICA_MIN, `Escreva pelo menos ${DICA_MIN} letras.`) }) };
export const porId = { params: z.object({ id }) };
