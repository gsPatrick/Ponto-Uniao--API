/** As {chaves} que a equipe pode usar nas dúvidas e nos termos. Nome errado é recusado ao salvar: a pessoa nunca lê a chave crua. */
import { frasesDe } from "../../config/conteudo/regras-em-texto.js";
import { regrasAgora, regrasDe } from "../regras/regras.service.js";

const textos = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(textos) : []);
/** O que sobraria à vista. A taxa só existe no texto que é só da empresa. */
export function chavesErradas(valor, publico) {
  const certas = Object.keys(frasesDe(regrasDe(1), publico));
  return [...new Set(textos(valor).flatMap((t) => t.replace(/\{([a-z_]+)\}/g, (tudo, k) => (certas.includes(k) ? "" : tudo)).match(/\{[^{}]*\}?|[^\s{}]*\}/g) || []))];
}
/** partes: [[valor, publico]]. Para o `superRefine` de cada conteúdo. */
export const semChaveErrada = (partes) => (valor, ctx) => {
  for (const [v, publico] of partes(valor)) for (const chave of chavesErradas(v, publico)) ctx.addIssue({ code: "custom", message: `${chave} não existe. Use uma chave da lista.` });
};
/** Nome e valor de hoje, para mostrar ao lado do campo. */
export async function chavesDeHoje() {
  const { valores } = await regrasAgora(), de = (publico) => Object.entries(frasesDe(valores, publico)).map(([nome, valor]) => ({ nome, valor }));
  return { todos: de(), empresa: de("empresa") };
}
