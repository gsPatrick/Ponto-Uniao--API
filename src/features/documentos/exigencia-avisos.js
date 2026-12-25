/** O que o Admin precisa saber antes de mudar a exigência de um documento. */
const DEIXA = {
  "contrato-social": "Sem o contrato social, a equipe deixa de conferir se a empresa existe como declarou, quem são os sócios e se quem abriu a conta pode responder por ela. Se a empresa também tiver procurador, os convidados esperam a procuração para publicar.",
  procuracao: "Sem a procuração no cadastro, a equipe deixa de conferir se quem abriu a conta pode representar a empresa. Para publicar, vale a regra da procuração.",
};
const VALE = "Vale para quem começar o cadastro depois. Quem já foi aprovado não muda.";
/** `antes` e `depois`: a chave `documentos`. */
export function avisosDosDocumentos(antes, depois) {
  const mudaram = Object.entries(depois).flatMap(([area, l]) => l.map((d) => [d, antes[area]?.find((x) => x.id === d.id)?.uso])).filter(([d, uso]) => d.uso !== uso);
  const frases = mudaram.flatMap(([d, uso]) => {
    if (d.uso === "exigido") return [`"${d.nome}" passa a ser exigido no cadastro. Para pedir também a quem já está aqui, use "Pedir a todos".`];
    return uso === "exigido" ? [DEIXA[d.id] ?? `"${d.nome}" deixa de ser exigido no cadastro, e a equipe deixa de conferir.`] : [];
  });
  return frases.length ? [...frases, VALE] : [];
}
