/** Peças de validação que várias features usam, com o texto que a tela mostra. */
import { z } from "zod";
import { ehFuncao } from "../config/funcoes.js";
import { SENHA_MAX, SENHA_MIN, VERSAO_LEGAL } from "../config/regras.js";
import { digitos, ehCnpj, ehCpf, limparCnpj } from "./documentos.js";

const ERRO_EMAIL = "Falta algo no e-mail. Exemplo: nome@email.com";
export const email = z.string(ERRO_EMAIL).trim().toLowerCase().max(80, ERRO_EMAIL).regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, ERRO_EMAIL);
export const senhaNova = z.string("Crie uma senha.").min(SENHA_MIN, `Use pelo menos ${SENHA_MIN} caracteres.`).max(SENHA_MAX, "Essa senha é longa demais.");
export const senhaAtual = z.string("Digite a sua senha.").min(1, "Digite a sua senha.").max(SENHA_MAX, "E-mail ou senha incorretos.");
export const cpf = z.string("Digite o CPF completo.").max(20, "Digite o CPF completo.").transform(digitos).refine(ehCpf, "Este CPF não existe. Confira os números.");
export const cnpj = z.string("Digite o CNPJ completo.").max(24, "Digite o CNPJ completo.").transform(limparCnpj).refine(ehCnpj, "Este CNPJ não existe. Confira os números.");
export const code = z.string("Digite os seis números.").regex(/^\d{6}$/, "Digite os seis números.");
export const id = z.uuid("Endereço inválido.");
export const texto = (max) => z.string().trim().max(max, `Use até ${max} letras.`);
/** A lista e a versão mudam com a API no ar: por isso a conferência é na hora. */
export const funcaoId = z.string("Escolha a função.").refine(ehFuncao, "Escolha a função.");
export const versaoLegal = z.string("Aceite os termos para continuar.").refine((v) => v === VERSAO_LEGAL, "Os termos mudaram. Atualize a página e leia de novo.");
