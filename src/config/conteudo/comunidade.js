/**
 * A Comunidade, que a equipe ajusta no painel pela chave `comunidade`: quem publica, o que passa por aprovação, tamanhos, limites, assuntos, motivos e textos.
 * Ligar e desligar a parte inteira é a regra COMUNIDADE_LIGADA. As dicas da equipe continuam em `dicas`.
 * [EX] Os valores são exemplos, até o cliente dizer. Item de lista não sai: desliga, porque o que já foi publicado aponta para ele.
 */
const itens = (pares) => pares.map(([id, nome]) => ({ id, nome, ligado: true }));
/** O que cada situação deixa fazer. Conta excluída não tem escolha: some. */
export const PODE = ["publicar", "ler", "nada"];
export const COMUNIDADE = {
  publicacaoPassaAntes: true, comentarioPassaAntes: false, comFoto: true, missoesParaPublicar: 0,
  suspensa: "ler", verificacao: "ler", desativada: "ler",
  limites: { nome: 30, lugar: 40, apresentacao: 160, publicacao: 500, comentario: 300, publicacoesPorDia: 5, comentariosPorDia: 50, denunciasParaEsconder: 3 },
  assuntos: itens([["conversa", "Conversa"], ["chegada", "Chegada"], ["trabalho", "No trabalho"], ["dinheiro", "Dinheiro"], ["cuidado", "Cuidado"]]),
  motivos: itens([["ofensa", "Ofende ou ameaça alguém"], ["dados", "Mostra dados de alguém"], ["mentira", "Conta algo que não é verdade"], ["propaganda", "Propaganda ou venda"], ["improprio", "Foto ou texto impróprio"], ["outro", "Outro motivo"]]),
  aviso: "Quem trabalha pelo Ponto União vai ver o que você escolher mostrar. As empresas não veem. Seu CPF, telefone, e-mail, Pix, ganhos e as lojas onde você trabalha nunca aparecem.",
  combinado: ["Trate todo mundo com respeito.", "Não coloque telefone, documento nem o nome de outra pessoa.", "Não conte segredos nem dados das lojas."],
};
/** [nome na tela, mínimo, máximo]. Texto já publicado não é cortado quando o limite diminui. */
export const FAIXAS = {
  nome: ["Nome de exibição: letras", 10, 60], lugar: ["Bairro ou cidade: letras", 10, 80], apresentacao: ["Apresentação: letras", 40, 1000], publicacao: ["Publicação: letras", 50, 5000], comentario: ["Comentário: letras", 50, 2000],
  publicacoesPorDia: ["Publicações por dia, por pessoa", 1, 100], comentariosPorDia: ["Comentários por dia, por pessoa", 1, 1000], denunciasParaEsconder: ["Denúncias que escondem até a equipe ver", 1, 100],
};
export const LISTAS_DA_COMUNIDADE = { assuntos: "Assunto", motivos: "Motivo da denúncia" };
const ligados = (l) => l.filter((i) => i.ligado).map((i) => [i.id, i.nome]);
/** O que GET /v1/config mostra. Quantas denúncias escondem fica de fora: diria a um grupo como calar alguém. */
export const comunidadeNaTela = ({ limites: { denunciasParaEsconder: _, ...limites }, assuntos, motivos, ...c }) => ({ ...c, limites, assuntos: ligados(assuntos), motivos: ligados(motivos) });
