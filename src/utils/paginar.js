/** Listas em partes: `cursor` é a posição de onde continuar. Devolve o formato { itens, proximo, total }. */
import { z } from "zod";

export const partes = (padrao = 20, maximo = 100) => ({ limite: z.coerce.number().int().min(1).max(maximo).default(padrao), cursor: z.coerce.number().int().min(0).max(1e6).default(0) });
export const emPartes = (itens, total, { limite, cursor }) => ({ itens, proximo: cursor + limite < total ? String(cursor + limite) : null, total });
