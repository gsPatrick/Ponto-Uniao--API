/** O que nenhum texto trocado pela equipe pode ter. Só contas com texto: não lê banco nem configuração. */
const SOLTOS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/** Tira o que não se vê: letra invisível muda a ordem do texto e esconde palavra. O zero-width joiner fica, porque monta emoji. */
export const limparTexto = (t) => t.normalize("NFC").replace(/\r\n?/g, "\n").replace(SOLTOS, "").replace(/\u00a0/g, " ").trim();
/** O mesmo valor, com cada texto limpo. */
export const limparTudo = (v) => (typeof v === "string" ? limparTexto(v) : Array.isArray(v) ? v.map(limparTudo) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limparTudo(x)])) : v);
/** [[caminho, valor]] de cada ponta: { a: ["x"] } → [["a.0", "x"]]. */
export const pontas = (v, caminho = "") => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => pontas(x, caminho ? `${caminho}.${k}` : k)) : [[caminho, v]]);

const HTML = /<\/?[a-z!][^>]*>?/i, CODIGO = /(?:java|vb)script\s*:|data\s*:\s*text\/html/i;
export const temCodigo = (t) => HTML.test(t) || CODIGO.test(t);
export const acusa = (t) => /fraud|golpe|adulterad|falsific/i.test(t);
/** A tela bloqueada fica à vista de qualquer um. */
export const temSegredo = (t) => /R\$|\{valor\}|\bCPF\b|\bCNPJ\b|(?<!\d)\d{6}(?!\d)|\d{3}\.\d{3}\.\d{3}-\d{2}/i.test(t);

const UNIDADES = "zero um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove".split(" ");
const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const porExtenso = (n) => (n < 20 ? UNIDADES[n] : n < 100 ? DEZENAS[Math.floor(n / 10)] + (n % 10 ? ` e ${UNIDADES[n % 10]}` : "") : "cem");
const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const OUTRAS = /adiciona|antecip/, DA_EMPRESA = /taxa (?:do ponto|da empresa|da plataforma|por missao)|empresa paga (?!adic)|cobra|por cima/;
/** "10%", "10,00 %", "10 por cento", "dez por cento". O número não pode ser pedaço de outro: "110%" e "2,10%" são outros. */
const escritas = (pct) => {
  const [inteiro, resto = ""] = String(pct).split("."), casas = resto ? `[.,]${resto}0*` : "(?:[.,]0+)?";
  const letras = Number.isInteger(pct) && pct <= 100 ? `|(?<![a-z])(?<! e )${semAcento(porExtenso(pct))}` : "";
  return new RegExp(`(?:(?<![\\d.,])0*${inteiro}${casas}${letras})\\s*(?:%|％|por\\s?cento|porcento)`, "g");
};
/**
 * A porcentagem da taxa da empresa, escrita à mão. `taxas`: a de sempre e a de agora. Devolve o trecho, ou "".
 * Adicional e antecipação têm porcentagem própria: passam quando o pedaço da frase fala deles, e não de quem paga a taxa.
 */
export function taxaEscrita(texto, taxas) {
  // Vírgula entre números fica: "13,37%".
  for (const parte of semAcento(texto).split(/[;:!?\n]|[.,](?!\d)/)) {
    if (OUTRAS.test(parte) && !DA_EMPRESA.test(parte)) continue;
    for (const t of taxas) { const achou = parte.match(escritas(t))?.[0]; if (achou) return achou.trim(); }
  }
  return "";
}
