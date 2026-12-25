import { z } from "zod";
import { id } from "../../utils/campos.js";

/** O formato de dentro é conferido só depois da assinatura, em aviso.service.js. */
export const aviso = { body: z.record(z.string(), z.unknown()) };
export const simular = { params: z.object({ id }), body: z.strictObject({ centavos: z.number().int().positive().optional() }) };
