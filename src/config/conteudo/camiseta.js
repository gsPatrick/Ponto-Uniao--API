/** Igual a WorkerShirt.js do front. */
export const TAMANHOS = ["PP", "P", "M", "G", "GG", "XG"];
export const ETAPAS_CAMISETA = ["pedida", "separada", "pronta", "entregue"];
export const CAMISETA = {
  tamanhos: TAMANHOS,
  modos: [{ id: "retirada", name: "Retirar" }, { id: "entrega", name: "Receber em casa" }],
  etapas: {
    retirada: [["pedida", "Pedida", "Dá para cancelar até aqui."], ["separada", "Separada", "A sua já tem dono."], ["pronta", "Pronta para retirar", "O local ainda será definido."], ["entregue", "Com você", "Use quando quiser."]],
    entrega: [["pedida", "Pedida", "Dá para cancelar até aqui."], ["separada", "Separada", "A sua já tem dono."], ["pronta", "A caminho", "Vai para o seu endereço."], ["entregue", "Com você", "Use quando quiser."]],
  },
  local: "Local de retirada: exemplo, a definir.",
};
