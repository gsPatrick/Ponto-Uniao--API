import { z } from "zod";
import { id } from "../../utils/campos.js";
import { pagina } from "../autonomo-missoes/autonomo-missoes.schema.js";

export const porId = { params: z.object({ id }) };
export const porEmpresa = { params: z.object({ empresa: id }) };
export const listar = { query: z.strictObject(pagina) };
