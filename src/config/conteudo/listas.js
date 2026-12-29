/**
 * As listas que a equipe edita no painel: motivos, opções, documentos, recusas, pedidos sobre os dados e limites de texto.
 * Item: { id, nome, ligado, ... }. O id não muda, e item não sai da lista: é desligado. Quem já usou continua com ele, e o registro antigo guarda o nome da época.
 * `fixos`: sempre ligados, porque o sistema depende deles ou porque é lei. Os valores daqui são os iniciais.
 */
import { PEDIDOS_LGPD } from "./ajuda.js";
import { DOCUMENTOS_INICIAIS, exigenciaInicial } from "./documentos.js";
import { MOTIVOS, OPCOES } from "./motivos.js";
import { OFERECE_INICIAL } from "./oferece.js";
import { RECUSAS_INICIAIS } from "./recusas.js";

const itens = (pares) => pares.map(([id, nome]) => ({ id, nome, ligado: true }));
export const LISTAS_INICIAIS = {
  motivos: {
    acertoDeHoras: itens(MOTIVOS.acertoDeHoras), entradaNegada: itens(MOTIVOS.entradaNegada),
    ganho: itens([["horas", "Horas a menos"], ["valor", "Valor por hora errado"], ["falta", "Missão que falta"], ["outro", "Outro motivo"]]),
    fatura: itens([["horas", "Horas a mais"], ["nao-veio", "A pessoa não veio"], ["valor", "Valor errado"], ["duas-vezes", "Cobrada duas vezes"], ["outro", "Outro"]]),
    falta: itens(MOTIVOS.falta),
    nota: itens([["nao-trabalhei", "Não trabalhei neste dia"], ["engano", "A nota foi por engano"], ["nao-verdade", "O comentário não é verdade"], ["maltratado", "Fui tratado mal"]]),
    notaDaLoja: itens([["nao-trabalhou", "A pessoa não trabalhou neste dia"], ["engano", "A nota foi por engano"], ["nao-verdade", "O comentário não é verdade"], ["ofende", "O comentário ofende alguém"]]),
    // Opcional ao cancelar, e só a equipe do Ponto União lê o que a empresa escolheu.
    cancelamento: itens([["nao-preciso", "Não preciso mais"], ["engano", "Publiquei errado"], ["data", "Mudou o dia ou o horário"], ["fechada", "A loja não vai abrir"], ["outro", "Outro"]]),
  },
  opcoes: {
    gastos: itens([["transporte", "Transporte"], ["alimentacao", "Alimentação"], ["uniforme", "Uniforme"], ["celular", "Celular"], ["outro", "Outro"]]), oferece: itens(OFERECE_INICIAL),
    // Toda missão mostra. O sistema esconde "comida" e "transporte" quando a loja oferece, pelo id.
    lembretes: itens([["comida", "Leve a sua comida. A loja não oferece refeição."], ["transporte", "O transporte é por sua conta."], ["camiseta", "Use a camiseta do Ponto União."], ["epi", "Use bota de segurança. Sem ela, não entra no depósito."]]),
    segmentos: itens(OPCOES.segmentos), transporte: itens(OPCOES.transporte),
    experiencias: itens([["atendimento", "Atendimento"], ["supermercado", "Supermercado"], ["restaurante", "Restaurante"], ["limpeza", "Limpeza"], ["estoque", "Estoque"], ["vendas", "Vendas"], ["eventos", "Eventos"], ["entregas", "Entregas"]]),
  },
  documentos: Object.fromEntries(Object.entries(DOCUMENTOS_INICIAIS).map(([area, l]) => [area, l.map((d) => ({ id: d.id, nome: d.name, ajuda: d.hint, texto: d.text, tipo: d.tipo, soFoto: !!d.photo, uso: exigenciaInicial(area, d.id) }))])),
  recusas: { itens: RECUSAS_INICIAIS.map(({ id, grupo, nome, texto }) => ({ id, grupo, nome, texto, ligado: true })) },
  // O que a pessoa ou a empresa lê quando a equipe não aprova, bloqueia ou desativa. Só a equipe recebe a lista, em GET /equipe/motivos.
  motivosDaEquipe: {
    cadastro: itens([["outra", "O documento é de outra pessoa"], ["dados", "Os dados não batem com o documento"], ["repetida", "Já existe outra conta com estes dados"]]),
    desativarAutonomo: itens([["pedido", "A pessoa pediu"], ["regras", "Não seguiu as regras do Ponto União"], ["contato", "Não conseguimos falar com você"]]),
    desativarEmpresa: itens([["pedido", "A empresa pediu"], ["regras", "Não seguiu as regras do Ponto União"], ["contato", "Não conseguimos falar com a empresa"]]),
    bloquearEmpresa: itens([["endereco", "Endereço da loja em análise"], ["resposta", "A loja não respondeu à equipe"], ["regras", "Não seguiu as regras do Ponto União"]]),
  },
  lgpd: { pedidos: PEDIDOS_LGPD.map((p) => ({ id: p.id, nome: p.name, texto: p.tile ?? "", ligado: true })) },
};
/** Documento tem três estados; os outros itens, dois. */
export const estaLigado = (i) => (i.uso ? i.uso !== "desligado" : i.ligado);
export const desligar = (i) => ({ ...i, ...(i.uso ? { uso: "desligado" } : { ligado: false }) });
export const LISTAS = Object.keys(LISTAS_INICIAIS);
/** Os que não desligam. Sem "Outro motivo", quem tem um caso diferente ficaria sem saída. */
export const FIXOS = {
  motivos: { acertoDeHoras: ["outro"], entradaNegada: ["outro"], ganho: ["outro"], fatura: ["outro"], falta: ["outro"], nota: [], notaDaLoja: [], cancelamento: ["outro"] }, opcoes: { gastos: ["outro"], oferece: [], lembretes: [], segmentos: ["outro"], transporte: [], experiencias: [] },
  documentos: { autonomo: [], empresa: [] }, recusas: { itens: [] }, motivosDaEquipe: { cadastro: [], desativarAutonomo: [], desativarEmpresa: [], bloquearEmpresa: [] }, lgpd: { pedidos: PEDIDOS_LGPD.map((p) => p.id) },
};
/** { nome: [nome na tela, inicial, mínimo, máximo] }. Texto já gravado não é cortado quando o limite diminui. */
export const FAIXA_DO_LIMITE = {
  justificativa: ["Explicação da falta", 400, 50, 2000], contestacaoDaNota: ["Explicação sobre uma avaliação", 400, 50, 2000], pedidoDosDados: ["Pedido sobre os dados", 500, 50, 2000],
  acertoDeHoras: ["Explicação dos horários informados", 400, 50, 2000], entradaNegada: ["Explicação da entrada negada", 400, 50, 2000], contestacaoDoGanho: ["Explicação sobre um valor recebido ou em análise", 400, 50, 2000],
  contestacaoDaFatura: ["Explicação sobre uma cobrança", 400, 50, 2000], mensagemDoSuporte: ["Mensagem para o suporte", 800, 50, 4000],
  apresentacao: ["Apresentação do autônomo", 160, 40, 1000], experiencias: ["Quantas experiências cabem no perfil", 20, 1, 100],
  // 15 é o teto da lei: a LGPD, art. 19, II, dá até 15 dias, contados do pedido, para a resposta completa. O painel só encurta.
  relatoDeAcidente: ["Relato de um acidente", 500, 50, 2000], prazoDosDados: ["Dias para responder um pedido sobre os dados", 15, 1, 15],
};
export const LIMITES = Object.fromEntries(Object.entries(FAIXA_DO_LIMITE).map(([k, [, inicial]]) => [k, inicial]));
export const tetoDe = (k) => FAIXA_DO_LIMITE[k][3];

const ligados = (l) => l.filter((i) => i.ligado), pares = (l) => l.map((i) => [i.id, i.nome]), textos = (l) => l.map((i) => [i.nome, i.nome, i.id]);
/** No jeito que GET /v1/config sempre entregou. `desligados`: só para mostrar o nome a quem já tinha escolhido. */
export const listasNaTela = ({ motivos, opcoes, limites }) => ({
  motivos: {
    ...MOTIVOS, acertoDeHoras: pares(ligados(motivos.acertoDeHoras)), entradaNegada: pares(ligados(motivos.entradaNegada)), ganho: textos(ligados(motivos.ganho)), fatura: textos(ligados(motivos.fatura)), falta: pares(ligados(motivos.falta)), nota: textos(ligados(motivos.nota)), notaDaLoja: textos(ligados(motivos.notaDaLoja)), cancelamento: textos(ligados(motivos.cancelamento)) },
  opcoes: {
    ...OPCOES, gastos: textos(ligados(opcoes.gastos)), oferece: pares(ligados(opcoes.oferece)), lembretes: pares(ligados(opcoes.lembretes)), segmentos: pares(ligados(opcoes.segmentos)), transporte: pares(ligados(opcoes.transporte)), experiencias: ligados(opcoes.experiencias).map((i) => i.nome) },
  desligados: Object.fromEntries([...["falta", "acertoDeHoras", "entradaNegada"].map((k) => [k, motivos[k]]), ...["segmentos", "transporte", "oferece"].map((k) => [k, opcoes[k]])].map(([k, l]) => [k, pares(l.filter((i) => !i.ligado))])),
  limites,
});
const ICONE = Object.fromEntries(PEDIDOS_LGPD.map((p) => [p.id, p.icon]));
/** Sem texto, o pedido aparece só na folha, e não como cartão. */
export const pedidosNaTela = ({ pedidos }) => ligados(pedidos).map((p) => ({ id: p.id, name: p.nome, ...(p.texto && { tile: p.texto, icon: ICONE[p.id] ?? "doc" }) }));
