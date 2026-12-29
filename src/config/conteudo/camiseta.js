/** Igual a WorkerShirt.js do front. */
export const TAMANHOS = ["PP", "P", "M", "G", "GG", "XG"];
/** Como a equipe edita: desligado some da escolha, e o pedido já feito continua com o tamanho. */
export const TAMANHOS_EDITAVEIS = TAMANHOS.map((nome) => ({ id: nome.toLowerCase(), nome, ligado: true }));
export const tamanhosNaTela = (l) => l.filter((t) => t.ligado).map((t) => t.nome);
/** Antes da primeira etapa: o Pix que a equipe confere. */
export const ESPERA_PIX = "pagamento";
export const ETAPAS_CAMISETA = ["pedida", "separada", "pronta", "entregue"];
export const CAMISETA = {
  tamanhos: TAMANHOS,
  modos: [{ id: "retirada", name: "Retirar" }, { id: "entrega", name: "Receber em casa" }],
  etapas: {
    retirada: [["pedida", "Pedida", "Dá para cancelar até aqui."], ["separada", "Separada", "A sua já tem dono."], ["pronta", "Pronta para retirar", "O local ainda será definido."], ["entregue", "Com você", "Leve quando for trabalhar."]],
    entrega: [["pedida", "Pedida", "Dá para cancelar até aqui."], ["separada", "Separada", "A sua já tem dono."], ["pronta", "A caminho", "Vai para o seu endereço."], ["entregue", "Com você", "Leve quando for trabalhar."]],
  },
  local: "Local de retirada: exemplo, a definir.",
};
