/** Rascunho aceita campo pela metade; quem confere tudo é o envio (cadastro-conferir.service.js). */
import { z } from "zod";
import { email, funcaoId, texto } from "../../utils/campos.js";

const endereco = { cep: texto(9), rua: texto(120), numero: texto(12), complemento: texto(60), bairro: texto(80), cidade: texto(80), uf: texto(2), cepVisto: texto(9), cepLido: z.boolean() };
const autonomo = {
  nome: texto(80), nascimento: texto(10), celular: texto(16), mae: texto(80), semMae: z.boolean(), contatoNome: texto(50), contatoTelefone: texto(16),
  ...endereco, documento: z.enum(["rg", "cnh"]),
  funcoes: z.array(funcaoId).max(60), distancia: z.enum(["1", "2", "5", "10", "todas"]), dias: z.array(z.enum(["0", "1", "2", "3", "4", "5", "6"])).max(7),
  transporte: z.enum(["", "pe", "bicicleta", "onibus", "moto", "carro"]), experiencias: z.array(texto(60)).max(20),
  pixTipo: z.enum(["cpf", "celular", "email", "aleatoria"]), pixChave: texto(60), pixCelular: texto(16).nullable(), pixEmail: texto(80).nullable(),
};
const empresa = {
  nome: texto(40), segmento: z.enum(["", "mercado", "atacado", "padaria", "farmacia", "loja", "outro"]), telefone: texto(16),
  razao: texto(160), atividade: texto(200),
  respNome: texto(80), respCpf: texto(14), respCelular: texto(16), vinculo: z.enum(["socio", "procurador"]),
  unidade: texto(24), chegada: texto(140), ...endereco,
  gestores: z.array(z.strictObject({ id: texto(40).optional(), nome: texto(50).min(3, "Escreva o nome."), email, papel: z.enum(["gerente", "financeiro"]), unidade: z.literal("").optional(), convite: z.boolean().optional() })).max(30),
  emailFatura: texto(80).nullable(), pagamento: z.enum(["boleto", "pix"]), limite: z.string().regex(/^\d{1,9}$/, "Limite inválido."), pedido: texto(30),
};
const etapa = { max: z.number().int().min(0).max(6) };
const RASCUNHO = { autonomo: z.strictObject({ ...autonomo, ...etapa }).partial(), gestor: z.strictObject({ ...empresa, ...etapa }).partial() };
/** Cada tipo de conta tem o próprio rascunho. */
export const salvar = (req) => ({ body: RASCUNHO[req.conta.tipo] ?? z.never() });
export const pedirEnvio = { body: z.strictObject({ papel: z.enum(["frente", "verso", "selfie", "contrato", "procuracao", "nova"]) }) };
