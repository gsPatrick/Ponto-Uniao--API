import { z } from "zod";
import { id } from "../../utils/campos.js";

/** O formato de dentro é conferido só depois da assinatura, em aviso.service.js. */
export const aviso = { body: z.record(z.string(), z.unknown()) };
export const avisoDoGateway = { params: z.object({ credencial: id, segredo: z.string().min(1).max(200) }), body: z.record(z.string(), z.unknown()).optional() };
export const simular = { params: z.object({ id }), body: z.strictObject({ centavos: z.number().int().positive().optional() }) };
