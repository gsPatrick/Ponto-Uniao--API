import { z } from "zod";
import { senhaNova, texto, versaoLegal } from "../../utils/campos.js";
import { ehNomeCompleto } from "../../utils/documentos.js";

const params = z.object({ token: z.string().max(100) });
export const porToken = { params };
export const aceitar = { params, body: z.strictObject({ nome: texto(50).refine(ehNomeCompleto, "Escreva nome e sobrenome."), senha: senhaNova, aceite: versaoLegal }) };
