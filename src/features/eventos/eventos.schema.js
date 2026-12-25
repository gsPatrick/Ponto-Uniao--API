import { z } from "zod";
export const abrir = { query: z.object({ area: z.enum(["autonomo", "empresa", "equipe"]).optional() }) };
