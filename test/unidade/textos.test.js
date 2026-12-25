/** Os e-mails e os avisos de exemplo, lidos como a pessoa lê. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { EXEMPLOS } from "../../src/features/avisos/avisos.constants.js";
import { EXEMPLOS_EMAIL, EXTREMOS_EMAIL } from "../../src/templates/email/exemplos.js";
import { montarEmail } from "../../src/utils/email-html.js";
import { falaDaTaxa, sujeira } from "../apoio/texto-limpo.js";

const lido = (html) => html.replace(/<(style|title)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ");
test("a conferência pega o que está errado e deixa passar o que está certo", () => {
  for (const ruim of ["Vence em .", "Você volta em undefined", "R$ no Pix", "R$ NaN", "24 denbsp;dezembro", "Olá, .", "Volta em /12", "às ,"]) assert.notDeepEqual(sujeira(ruim), [], ruim);
  for (const bom of ["R$ 1.234,56 em 26/12, às 14h30.", "R$\u00a00,00", "24 de&nbsp;dezembro", "Operador de caixa, Hoje, 14h às 18h. Boa missão!"]) assert.deepEqual(sujeira(bom), [], bom);
  assert(falaDaTaxa("A empresa paga 10% por cima do valor")); assert(!falaDaTaxa("Com a taxa de antecipação, você recebe R$ 98,00"));
});
test("nenhum e-mail sai com sobra de código, valor vazio ou data vazia", () => {
  for (const x of [...EXEMPLOS_EMAIL, ...EXTREMOS_EMAIL]) {
    const { assunto, texto, html } = montarEmail(x.modelo, x.dados), nome = `${x.modelo} ${x.extra}`;
    for (const t of [assunto, texto.replace(/https?:\/\/\S+/g, ""), lido(html)]) assert.deepEqual(sujeira(t), [], nome);
    if (x.dados.area !== "empresa") assert(!falaDaTaxa(texto), `${nome}: fala da taxa da empresa`);
  }
});
test("nenhum aviso de exemplo sai sujo nem conta a taxa ao autônomo", () => {
  for (const [area, lista] of Object.entries(EXEMPLOS)) for (const [tipo, textos] of Object.entries(lista)) for (const t of textos) {
    assert.deepEqual(sujeira(t), [], `${area} ${tipo}`); if (area === "autonomo") assert(!falaDaTaxa(t), tipo);
  }
});
