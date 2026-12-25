/** As {chaves} que a equipe pode usar nas dúvidas e nos termos. Nome errado é recusado ao salvar: a pessoa nunca lê a chave crua. */
import { frasesDe } from "../../config/conteudo/regras-em-texto.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { regrasAgora } from "../regras/regras-ler.service.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";

const NOMES = { "": [], todos: Object.keys(frasesDe(regrasDe(1))), empresa: Object.keys(frasesDe(regrasDe(1), "empresa")) };
/** O que sobraria à vista. `quais`: "todos", "empresa", a lista das chaves do campo ou vazio, quando ele não aceita nenhuma. A taxa só existe no texto que é só da empresa. */
export const chavesErradas = (texto, quais = "") => texto.replace(/\{([a-z_]+)\}/g, (tudo, k) => ((Array.isArray(quais) ? quais : NOMES[quais]).includes(k) ? "" : tudo)).match(/\{[^{}]*\}?|[^\s{}]*\}/g) ?? [];
/** Nome e valor de hoje, para mostrar ao lado do campo. */
export async function chavesDeHoje() {
  const [{ valores }, dados] = await Promise.all([regrasAgora(), conteudoAtual()]), de = (publico) => Object.entries(frasesDe(valores, publico, dados)).map(([nome, valor]) => ({ nome, valor }));
  return { todos: de(), empresa: de("empresa") };
}
