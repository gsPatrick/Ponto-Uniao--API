import { z } from "zod";
import { cnpj } from "../../utils/campos.js";
import { digitos } from "../../utils/documentos.js";

export const porCep = { params: z.object({ cep: z.string().max(12).transform(digitos).refine((v) => v.length === 8, "O CEP tem 8 números.") }) };
export const porCnpj = { params: z.object({ cnpj }) };
