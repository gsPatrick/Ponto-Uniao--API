import { z } from "zod";
import { id } from "../../utils/campos.js";

const params = z.object({ id: z.string().trim().min(1).max(60) });
const trocar = z.boolean().default(false);
export const porDocumento = { params, body: z.strictObject({ trocar }) };
export const confirmar = { params, body: z.strictObject({ arquivo: id, trocar }) };
export const abrir = { params, query: z.object({ parte: z.enum(["arquivo", "frente", "verso", "selfie", "contrato", "procuracao"]).optional() }) };
