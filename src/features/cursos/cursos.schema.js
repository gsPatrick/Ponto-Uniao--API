import { z } from "zod";
export const porCurso = { params: z.object({ id: z.string().max(40) }) };
