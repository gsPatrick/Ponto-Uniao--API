import { z } from "zod";
import { versaoLegal } from "../../utils/campos.js";
export const aceitar = { body: z.strictObject({ versao: versaoLegal }) };
