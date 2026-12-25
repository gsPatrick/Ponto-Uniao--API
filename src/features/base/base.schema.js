import { z } from "zod";

/** "missions:1a2b,paid:3c4d". Parte que a tela não tem, ou com marca velha, vem de novo. */
export const ver = { query: z.object({ tem: z.string().max(1000).transform((v) => new Map(v.split(",").map((par) => par.split(":")))).optional() }) };
