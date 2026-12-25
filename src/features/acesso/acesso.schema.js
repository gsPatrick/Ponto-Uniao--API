import { z } from "zod";
import { cnpj, code, cpf, email, senhaAtual, senhaNova, texto, versaoLegal as aceite } from "../../utils/campos.js";
import { ehNomeCompleto } from "../../utils/documentos.js";

const tipo = z.enum(["autonomo", "empresa", "equipe"]);
const uso = z.enum(["cadastro", "senha", "duasEtapas"]);

export const consultaCpf = { body: z.strictObject({ cpf }) };
export const consultaCnpj = { body: z.strictObject({ cnpj }) };
export const cadastro = { body: z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("autonomo"), nome: texto(80).refine(ehNomeCompleto, "Escreva nome e sobrenome.").optional(), email, senha: senhaNova, cpf, aceite }),
  z.strictObject({ tipo: z.literal("empresa"), nome: texto(40).min(3, "Escreva o nome da empresa.").optional(), email, senha: senhaNova, cnpj, aceite }),
]) };
export const pedirCodigo = { body: z.strictObject({ email, uso, tipo: tipo.optional() }) };
export const conferirCodigo = { body: z.strictObject({ email, uso, code, tipo: tipo.optional() }) };
export const entrar = { body: z.strictObject({ email, senha: senhaAtual, tipo: tipo.optional() }) };
export const trocarSenha = { body: z.strictObject({ permissao: z.string().min(20).max(100), senha: senhaNova }) };
