/**
 * O título e a observação de cada papel. O rodapé, a razão social e o nome da taxa ficam em `empresa`; os contatos, em `contatos`.
 * A observação começa vazia, e vazia não aparece. Os do trabalhador nunca falam da taxa da empresa: quem confere é conteudos-conferir.service.js.
 */
export const PAPEIS = {
  fatura: { titulo: "Fatura de {mes}", observacao: "" },
  comprovante: { titulo: "Comprovante de pagamento", observacao: "" },
  gastos: { titulo: "Gastos do mês", observacao: "" },
  extrato: { titulo: "Extrato de repasses", observacao: "" },
  informe: { titulo: "Informe de {ano}", observacao: "" },
  pix: { titulo: "Comprovante de Pix", observacao: "" },
  aceite: { titulo: "Comprovante de aceite", observacao: "" },
};
/** nome no painel, e a {chave} que cabe no título. Sem ela, duas faturas ficariam com o mesmo nome. */
export const SOBRE_PAPEIS = {
  fatura: ["Fatura", "mes"], comprovante: ["Comprovante da fatura"], gastos: ["Gastos do mês"], extrato: ["Extrato do trabalhador"], informe: ["Informe do ano", "ano"], pix: ["Comprovante de Pix"], aceite: ["Comprovante de aceite"],
};
