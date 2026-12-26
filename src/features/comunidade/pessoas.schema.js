import { z } from "zod";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

const TETO = 5000, opcao = z.string().max(40), liga = z.boolean(); // os tamanhos de verdade são do painel, e o serviço confere
export const porId = { params: z.object({ id }) };
export const listar = { query: z.object({ assunto: opcao.optional(), perfil: id.optional(), limite: partes(20, 50).limite, cursor: z.string().max(300).optional() }) };
export const comentarios = { params: z.object({ id }), query: z.object(partes(20, 50)) };
export const perfil = { body: z.strictObject({ nome: texto(TETO), lugar: texto(TETO).default(""), apresentacao: texto(TETO).default(""), mostra: z.strictObject({ foto: liga, lugar: liga, funcoes: liga, conquistas: liga, pontos: liga.default(true) }) }) };
export const publicar = { body: z.strictObject({ assunto: opcao, texto: texto(TETO), foto: id.optional() }) };
export const comentar = { params: z.object({ id }), body: z.strictObject({ texto: texto(TETO) }) };
export const denunciar = { body: z.strictObject({ tipo: z.enum(["item", "perfil"]), id, motivo: opcao, texto: texto(400).default("") }) };
export const contestar = { body: z.strictObject({ id: id.optional(), texto: texto(TETO) }) };
export const fila = { query: z.object({ filtro: z.enum(["analise", "denuncias", "contestacoes", "retiradas", "todos", "fora"]).default("analise"), busca: texto(80).default(""), ...partes() }) };
const motivo = texto(300);
const decide = (sim, nao, mais = {}) => ({ params: z.object({ id }), body: z.discriminatedUnion("decisao", [z.strictObject({ decisao: z.literal(sim), motivo: motivo.default("") }), z.strictObject({ decisao: z.literal(nao), motivo: motivo.min(3, "Diga o motivo. A pessoa vai ler."), ...mais })]) });
export const decidirItem = decide("publicar", "retirar", { limitar: z.boolean().default(false) });
export const decidirPerfil = decide("liberar", "parar");
