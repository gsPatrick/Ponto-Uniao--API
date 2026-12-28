import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { TIPOS_RECEBER } from "../../utils/pix.js";
import { REGRAS } from "../equipe-apoio/equipe-regras.constants.js";
import { POR_CHAVE } from "../equipe-apoio/equipe-apoio.constants.js";
import { CATALOGO, MOTIVO_MAX, MOTIVO_MIN, NOME_DE } from "./regras.constants.js";

const versao = z.number("Diga de qual versão você partiu.").int().min(1);
const receber = z.strictObject({ tipo: z.enum(["", ...TIPOS_RECEBER], "Escolha o tipo da chave Pix."), chave: texto(120), titular: texto(120), banco: texto(120), instrucao: texto(300) }).partial();
const valores = REGRAS.extend({ FUNCOES: POR_CHAVE.funcoes.optional(), RECEBER: receber.optional() }).refine((v) => Object.keys(v).length, "Mude pelo menos uma regra.");
const dia = z.iso.date("Dia inválido.");
export const publicar = { body: z.strictObject({ base: versao, valores, motivo: texto(MOTIVO_MAX).min(MOTIVO_MIN, "Conte o motivo da troca."), senha: z.string().min(1, "Digite a sua senha.").max(200).optional() }) };
export const previa = { body: z.strictObject({ base: versao.optional(), valores }) };
export const historico = { query: z.object({ regra: z.enum([...Object.keys(CATALOGO), ...Object.keys(NOME_DE)], "Esta regra não existe.").optional(), quem: id.optional(), de: dia.optional(), ate: dia.optional(), ...partes(20, 100) }) };
export const porVersao = { params: z.object({ versao: z.coerce.number("Versão inválida.").int().min(1).max(2_000_000_000) }) };
