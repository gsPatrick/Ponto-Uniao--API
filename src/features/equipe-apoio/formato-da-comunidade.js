/** O formato da chave `comunidade`. */
import { z } from "zod";
import { COMUNIDADE, FAIXAS, PODE } from "../../config/conteudo/comunidade.js";
import { texto } from "../../utils/campos.js";

const inteiro = (min, max) => { const erro = `Use um número de ${min} a ${max}.`; return z.number(erro).int(erro).min(min, erro).max(max, erro); };
const frase = (max) => texto(max).min(1, "Preencha todos os textos."), pode = z.enum(PODE, "Escolha publicar, ler ou nada.");
/** Item inicial não sai: publicação e denúncia guardam o id dele. `sempre` não desliga. */
const lista = (nome, sempre = []) => z.array(z.strictObject({ id: z.string().regex(/^[a-z0-9-]{1,40}$/, "Use só letras minúsculas, números e traço no id."), nome: frase(40), ligado: z.boolean("Diga se este item fica ligado.") })).max(20, "Use até 20 itens.")
  .refine((l) => new Set(l.map((x) => x.id)).size === l.length && new Set(l.map((x) => x.nome.toLowerCase())).size === l.length, "Há dois itens iguais.")
  .refine((l) => COMUNIDADE[nome].every((i) => l.some((x) => x.id === i.id)), "Item não sai da lista. Desligue.")
  .refine((l) => l.some((x) => x.ligado) && sempre.every((id) => l.find((x) => x.id === id)?.ligado), "Deixe pelo menos um item ligado, e “Outro motivo” sempre ligado.");
export const FORMATO_DA_COMUNIDADE = z.strictObject({
  publicacaoPassaAntes: z.boolean(), comentarioPassaAntes: z.boolean(), comFoto: z.boolean(), missoesParaPublicar: inteiro(0, 1000), suspensa: pode, verificacao: pode, desativada: pode,
  limites: z.strictObject(Object.fromEntries(Object.entries(FAIXAS).map(([k, [, min, max]]) => [k, inteiro(min, max)]))),
  assuntos: lista("assuntos"), motivos: lista("motivos", ["outro"]), aviso: frase(400), combinado: z.array(frase(160)).min(1, "Deixe pelo menos um.").max(8, "Use até 8."),
});
