import { z } from "zod";
import { texto } from "../../utils/campos.js";
import { digitos } from "../../utils/documentos.js";
import { ehFixoOuCelular } from "../../utils/telefone.js";

const CURTO = "Escreva pelo menos 2 letras.";
const LINHA = 120; // o limite das folhas de editar do front
/** Vazio apaga o dado; escrito, precisa de pelo menos duas letras. */
const opcional = (max) => texto(max).refine((v) => !v || v.length >= 2, CURTO);
const algum = (v) => Object.keys(v).length > 0;
const NADA = "Diga o que mudar.";

export const perfil = { body: z.strictObject({
  apelido: opcional(30), bio: texto(160),
  // As oito sugestões são do front; o cadastro também aceita texto livre.
  experiencias: z.array(texto(60).min(1, "Escreva a experiência.")).max(20, "Escolha até 20.").transform((v) => [...new Set(v)]),
  transporte: z.enum(["", "pe", "bicicleta", "onibus", "moto", "carro"], "Escolha uma das opções."),
  contatoNome: opcional(LINHA), contatoTelefone: texto(20).refine((v) => !v || ehFixoOuCelular(v), "Use o DDD e o número. Exemplo: (11) 90000-0000"),
  endereco: texto(LINHA).min(2, CURTO),
  // É o CEP que diz a distância até as missões. Endereço novo sem ele fica sem distância.
  cep: texto(9).transform(digitos).refine((v) => !v || v.length === 8, "O CEP tem 8 números."),
}).partial().refine(algum, NADA) };

const dia = z.iso.date("Dia inválido.");
const DIAS_MAX = 1000;
export const agenda = { body: z.strictObject({
  bloqueados: z.array(dia).max(DIAS_MAX, "São dias demais. Libere alguns antes.").transform((v) => [...new Set(v)].sort()),
  dias: z.array(z.enum(["0", "1", "2", "3", "4", "5", "6"], "Dia da semana inválido.")).max(7).transform((v) => [...new Set(v)]),
}).partial().refine(algum, NADA) };
