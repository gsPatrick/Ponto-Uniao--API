import { DATA, MUDANCAS, VERSAO } from "../regras-texto/textos/meta.js";
import { mudancasDesde } from "../regras-texto/mudancas.js";
import { VERSAO_LEGAL, aplicarVersaoLegal } from "../regras.js";

/** Versão enviada junto com o aceite do cadastro. Sobe quando o texto muda (config/regras-texto/textos/meta.js) e, sozinha, quando muda uma regra citada nele. */
export { VERSAO_LEGAL as LEGAL_VERSION };
export let LEGAL_DATE = DATA;
/** O nome é o da página: muda quando a equipe troca em Sistema. */
const TEXTO_DE = { "/termos": "termos", "/privacidade": "privacidade", "/conta-propria": "conta-propria" };
export const LEGAL_LINKS = [
  { href: "/termos", name: "Termos de uso" },
  { href: "/privacidade", name: "Política de privacidade" },
  { href: "/conta-propria", name: "Trabalho por conta própria" },
];
/** Os textos que cada área aceita. */
export const legalFor = (area) => (area === "empresa" ? LEGAL_LINKS.filter((l) => l.href !== "/conta-propria") : LEGAL_LINKS);
/** O que mudou nesta versão, em poucas palavras. Aparece na folha de novo aceite. */
export let LEGAL_CHANGES = MUDANCAS;
/** Só o que mudou depois da versão que a pessoa aceitou. */
export let mudancasDepoisDe = (area, aceita) => mudancasDesde(area, aceita, { base: VERSAO, versoes: [], textos: MUDANCAS[area] });
aplicarVersaoLegal(VERSAO);
/** Uma versão publicada pela equipe passa a ser a que todos precisam aceitar. */
export function aplicarLegal({ versao, data, mudancas, textos }, depoisDe) {
  for (const l of LEGAL_LINKS) l.name = textos?.[TEXTO_DE[l.href]]?.title || l.name;
  aplicarVersaoLegal(versao);
  LEGAL_DATE = data; LEGAL_CHANGES = mudancas; mudancasDepoisDe = depoisDe;
}
