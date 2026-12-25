import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { exigencias, forma } from "../empresa-missoes/empresa-missoes.schema.js";

const vazio = z.literal("");
/** Só o que se repete: os dias ficam de fora. */
export const guardar = { body: z.object({ ...forma, ...exigencias, unit: id.or(vazio).default(""), notes: texto(300).default(""), contact: id.or(vazio).default("") }) };
export const porId = { params: z.object({ id }) };
