import { z } from "zod";
import { FATURA_LIGADA } from "../../config/regras.js";
import { email, id, texto } from "../../utils/campos.js";
import { digitos } from "../../utils/documentos.js";
import { ehFixoOuCelular } from "../../utils/telefone.js";

const CURTO = "Escreva pelo menos 2 letras.";
const algum = (v) => Object.keys(v).length > 0;
const NADA = "Diga o que mudar.";
const parcial = (campos) => z.strictObject(campos).partial().refine(algum, NADA);
const PAPEIS = { dono: "dono", gerente: "gerente", financeiro: "financeiro" };

/** Razão, CNPJ, `desde`, procuração e situação não estão aqui: só a equipe muda. */
export const dados = { body: parcial({
  nome: texto(40).min(2, CURTO), segmento: z.enum(["mercado", "atacado", "padaria", "farmacia", "loja", "outro"], "Escolha um dos tipos."),
  telefone: texto(20).refine(ehFixoOuCelular, "Use o DDD e o número. Exemplo: (11) 3000-0000"), email,
  sobre: texto(160).refine((v) => !v || v.length >= 10, "Escreva pelo menos 10 letras."),
}) };
export const cobranca = { body: parcial({
  emailFatura: email, pagamento: z.enum(["boleto", "pix"], "Escolha boleto ou Pix."), pedido: texto(30).refine((v) => !v || v.length >= 2, CURTO),
  limite: z.string("Limite inválido.").regex(/^\d{1,9}$/, "Limite inválido."), separar: z.boolean(), autoHoras: z.enum(["nunca", "24", "48", "72"], "Escolha um dos prazos."), modo: z.enum(["fatura", "saldo"], "Escolha fatura ou saldo.").refine((v) => FATURA_LIGADA || v === "saldo", "A fatura mensal está desligada."),
}) };

const params = z.object({ id });
export const porId = { params };
const unidade = {
  nome: texto(24).min(2, "Escreva o nome da unidade."), cep: texto(9).transform(digitos).refine((v) => !v || v.length === 8, "O CEP tem 8 números."),
  endereco: texto(140).min(8, "Escreva a rua, o número e o bairro."), chegada: texto(140),
};
export const criarUnidade = { body: z.strictObject({ ...unidade, cep: unidade.cep.default(""), chegada: unidade.chegada.default("") }) };
export const editarUnidade = { params, body: parcial(unidade) };

const gestor = { nome: texto(50).min(3, "Escreva o nome."), email, unidade: z.union([z.literal(""), id], "Escolha uma das unidades.") };
/** O convite só dá os papéis de GIVE, em lib/company.js do front. */
export const convidar = { body: z.strictObject({ ...gestor, papel: z.enum(["gerente", "financeiro"], "Convide como gerente ou financeiro."), unidade: gestor.unidade.default("") }) };
export const editarGestor = { params, body: parcial({ ...gestor, papel: z.enum(PAPEIS, "Escolha um dos papéis.") }) };
export const removerGestor = { params, body: z.strictObject({ senha: z.string().max(200).optional() }) };

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
export const gastos = { query: z.object({ mes: z.string().regex(MES, "Mês inválido.").optional(), unidade: id.optional() }) };
