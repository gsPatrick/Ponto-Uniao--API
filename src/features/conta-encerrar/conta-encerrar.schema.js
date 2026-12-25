import { z } from "zod";
import { senhaAtual } from "../../utils/campos.js";
import { relato } from "../suporte/suporte.schema.js";

const PALAVRA = "EXCLUIR";
export const excluir = { body: z.strictObject({
  senha: senhaAtual, confirmacao: z.string(`Para confirmar, escreva ${PALAVRA}.`).max(20).refine((v) => v.trim().toUpperCase() === PALAVRA, `Para confirmar, escreva ${PALAVRA}.`),
}) };
export const revisao = { body: z.strictObject({ texto: relato }) };
