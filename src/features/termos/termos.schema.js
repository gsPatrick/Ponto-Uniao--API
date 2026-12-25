import { z } from "zod";
import { id, versaoLegal } from "../../utils/campos.js";
export const aceitar = { body: z.strictObject({ versao: versaoLegal }) };
export const porId = { params: z.object({ id }) };
