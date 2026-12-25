/** Texto que vai para uma pessoa: nada de sobra de código, valor vazio nem data que não existe. */
const SUJO = [
  [/undefined|\bnull\b|\bNaN\b|\[object|Infinity|Invalid Date|\{\{|\}\}|\$\{/, "sobra de código"],
  [/(?<!&)nbsp;/i, "nbsp; solto"],
  [/R\$(?!(?:\s|&nbsp;)?-?\d)/, "valor vazio"],
  [/(?<!\p{L})(?:em|às|até|de)\s*(?:[.,;]|$)/iu, "data ou palavra que faltou"],
  [/,\s*[.,]|\(\s*\)|: *\.|(?<!\d)\/\d|\d\/(?!\d)/, "pedaço vazio"],
  [/—|–/, "travessão"],
];
export const sujeira = (texto) => SUJO.filter(([r]) => r.test(texto)).map(([r, nome]) => `${nome}: ${String(texto).match(r)[0]}`);
/** O autônomo nunca lê que a empresa paga uma taxa. A taxa de antecipar é dele, e essa ele vê. */
export const falaDaTaxa = (texto) => /taxa(?! (?:da|de) antecipa)|\b10\s?%|comiss[ãa]o|por cima do valor/i.test(texto);
