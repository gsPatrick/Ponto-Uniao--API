import { z } from "zod";
import { id } from "../../utils/campos.js";
import { APROXIMA_MAX } from "../../utils/foto.js";

const medida = (v) => v.min(-50).max(50);
const corte = (numero) => ({
  x: medida(numero()), y: medida(numero()), z: numero().min(1, "Corte inválido.").max(APROXIMA_MAX, "Corte inválido."),
  r: numero().int().min(-36000).max(36000).refine((v) => v % 90 === 0, "Corte inválido.").transform((v) => ((v % 360) + 360) % 360),
});
/** Na troca o corpo é a imagem, então o corte vem no endereço. Sem corte, vale o mesmo começo da tela. */
export const trocar = { query: z.union([z.strictObject(corte(z.coerce.number)), z.strictObject({})], "Corte inválido.") };
export const ajustar = { body: z.strictObject(corte(z.number)) };
export const abrir = { params: z.object({ id, tamanho: z.enum(["64", "128", "512", "inteira"]) }) };
export const porId = { params: z.object({ id }) };
/** Para a equipe, só o recorte: a foto inteira é da pessoa. */
export const abrirDaEquipe = { params: z.object({ id, tamanho: z.enum(["64", "128", "512"]) }) };
export const doConvite = { params: z.object({ token: z.string().max(100), tamanho: z.enum(["64", "128", "512"]) }) };
