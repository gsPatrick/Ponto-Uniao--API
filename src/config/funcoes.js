/** A equipe troca a lista pelo painel (conteúdo `funcoes`). As 15 funções de saída, iguais a lib/missions.js do front. `centavos` é o valor da hora sem adicional. */
export const FUNCOES = [
  { id: "caixa", nome: "Operador de caixa", centavos: 2000 }, { id: "reposicao", nome: "Reposição", centavos: 1800 },
  { id: "estoque", nome: "Estoque", centavos: 1800 }, { id: "padaria", nome: "Padaria", centavos: 1900, curso: true },
  { id: "hortifruti", nome: "Hortifrúti", centavos: 1800 }, { id: "pedidos", nome: "Pedidos online", centavos: 1800 },
  { id: "limpeza", nome: "Limpeza", centavos: 1700 }, { id: "acougue", nome: "Açougue", centavos: 2100, curso: true },
  { id: "embalagem", nome: "Embalagem", centavos: 1700 }, { id: "producao", nome: "Produção", centavos: 1800 },
  { id: "carga", nome: "Carga e expedição", centavos: 2000 }, { id: "atendimento", nome: "Atendimento", centavos: 1800 },
  { id: "promotor", nome: "Promoção de vendas", centavos: 2000 }, { id: "inventario", nome: "Inventário", centavos: 2000, conquista: "confianca" },
  { id: "precos", nome: "Pesquisa de preços", centavos: 1800, conquista: "pontual" },
];
export const funcao = (id) => FUNCOES.find((f) => f.id === id);
export const FUNCOES_PADRAO = FUNCOES.map((f) => ({ ...f }));
/** Troca o recheio da mesma lista: quem já importou `FUNCOES` vê a nova. */
export const aplicarFuncoes = (lista) => { FUNCOES.splice(0, FUNCOES.length, ...lista.map((f) => ({ ...f }))); };
/** As que recebem missão nova. A desligada continua valendo nas missões que já existem. */
export const ativas = () => FUNCOES.filter((f) => f.ativa !== false);
export const ehFuncao = (id) => FUNCOES.some((f) => f.id === id);
