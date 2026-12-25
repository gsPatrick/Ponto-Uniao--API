/** Confere o que uma pessoa escreve para as outras lerem. A equipe confere o resto. */
import { invalido } from "../../utils/app-error.js";
import { limparTexto, temCodigo } from "../../utils/conteudo-texto.js";

const CONTATO = [
  [/[^\s@]+@[^\s@]+\.[a-z]{2,}/i, "o e-mail"], [/\d{3}\.\d{3}\.\d{3}-\d{2}|(?<!\d)\d{11}(?!\d)/, "o documento ou o telefone"],
  [/(?<!\d)(?:\+?55\s?)?\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}(?!\d)|(?<!\d)9\d{4}[\s.-]?\d{4}(?!\d)/, "o telefone"], [/https?:\/\/|www\.|(?<![\p{L}\d])[\w-]+\.(?:com|net|org|br|me|ly|link|app)(?![\p{L}\d])/iu, "o endereço de site"],
];
export function textoDaPessoa(bruto, { campo, max, min = 0 }) {
  const t = limparTexto(bruto).replace(/\n{3,}/g, "\n\n");
  if (t.length < min) throw invalido("dado-invalido", min === 1 ? "Escreva alguma coisa." : `Escreva pelo menos ${min} letras.`, { campo });
  if (t.length > max) throw invalido("dado-invalido", `Use até ${max} letras.`, { campo });
  if (temCodigo(t)) throw invalido("dado-invalido", "Use só texto, sem código.", { campo });
  const achou = CONTATO.find(([r]) => r.test(t));
  if (achou) throw invalido("dado-invalido", `Tire ${achou[1]}. Assim você protege os seus dados e os dos outros.`, { campo });
  return t;
}
