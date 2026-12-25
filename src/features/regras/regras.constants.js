/**
 * O que cada regra é, em português, para o painel e para as telas de Regras. Limites: equipe-regras.constants.js. Valores iniciais: config/regras.js.
 *   vale      de quem é a versão que manda: a troca não mexe no que já existe
 *   publico   quem lê esta regra na tela de Regras. A taxa da empresa nunca vai para o autônomo
 *   definir   [EX] falta o cliente ou o advogado confirmar o valor
 */
export const GRUPOS = { dinheiro: "Dinheiro", reserva: "Reserva e presença", faltas: "Faltas e suspensão", horas: "Horas trabalhadas", publicar: "Publicar missões", perfil: "Perfil e cursos", contas: "Contas e convites" };
export const VALE = {
  missao: "Vale para as missões publicadas depois da troca. As já publicadas continuam como estavam.",
  reserva: "Vale para as reservas feitas depois da troca. As já feitas continuam como estavam.",
  agora: "Vale na próxima ação de cada pessoa. O que já foi feito não muda.",
  ganho: "Vale para as horas confirmadas depois da troca. As já confirmadas mantêm a data prevista.",
  antecipacao: "Vale para as antecipações pedidas depois da troca.",
  recarga: "Vale para as recargas pedidas depois da troca.",
  convite: "Vale para os convites enviados depois da troca. Os já enviados vencem no mesmo dia de antes.",
  turma: "Vale para as turmas criadas depois da troca. As já criadas ficam com os lugares que têm.",
  inscricao: "Vale para as inscrições feitas depois da troca. As já feitas continuam como estavam.",
  alerta: "Vale para as suspeitas marcadas depois da troca. As já marcadas continuam como estavam.",
  fatura: "Vale para as faturas fechadas depois da troca.",
};
const TODOS = ["autonomo", "empresa"], AUTONOMO = ["autonomo"], EMPRESA = ["empresa"];
const r = (grupo, nome, explica, unidade, vale, publico, definir = false) => ({ grupo, nome, explica, unidade, vale, publico, definir });
export const CATALOGO = {
  // O autônomo nunca vê esta: `publico` só tem a empresa, e a explicação chega a ela.
  TAXA_MISSAO_PCT: r("dinheiro", "Taxa da empresa", "Porcentagem que a empresa paga por cima do valor da pessoa.", "%", "missao", EMPRESA),
  REPASSE_DIA_SEMANA: r("dinheiro", "Dia do repasse", "Dia da semana em que a equipe faz o Pix dos autônomos. 0 é domingo, 5 é sexta.", "dia da semana", "ganho", AUTONOMO, true),
  TAXA_ANTECIPACAO_PCT: r("dinheiro", "Taxa da antecipação", "Descontada de quem pede para receber antes do repasse.", "%", "antecipacao", AUTONOMO, true),
  ANTECIPACAO_DIAS_UTEIS: r("dinheiro", "Prazo da antecipação", "Em quantos dias úteis o Pix antecipado sai. 0 é no mesmo dia, ou no próximo dia útil.", "dias úteis", "antecipacao", AUTONOMO, true),
  ANTECIPACAO_ATE_H: r("dinheiro", "Hora-limite da antecipação", "Até que hora do dia prometido o Pix antecipado sai.", "h", "antecipacao", AUTONOMO, true),
  RECARGA_MIN: r("dinheiro", "Recarga mínima", "O menor valor que a empresa pode pedir de saldo.", "R$", "recarga", EMPRESA, true),
  RECARGA_MAX: r("dinheiro", "Recarga máxima", "O maior valor que a empresa pode pedir de saldo de uma vez.", "R$", "recarga", EMPRESA, true),
  RECARGA_DIAS: r("dinheiro", "Validade da recarga", "Quanto tempo a empresa tem para pagar uma recarga pedida.", "dias", "recarga", EMPRESA, true),
  SALDO_BAIXO: r("dinheiro", "Aviso de saldo baixo", "Abaixo deste valor, a unidade recebe um aviso por recarga.", "R$", "agora", EMPRESA, true),
  FATURA_LIGADA: r("dinheiro", "Fatura mensal", "Desligada, toda empresa paga antes, com saldo. Ligada, volta a valer a forma de pagar de cada empresa.", "sim ou não", "missao", EMPRESA),
  FATURA_VENCE_DIA: r("dinheiro", "Vencimento da fatura", "Dia do mês seguinte em que a fatura vence.", "dia do mês", "fatura", EMPRESA, true),
  FATURA_BLOQUEIA_DIAS: r("dinheiro", "Bloqueio por atraso", "Dias de atraso da fatura até a empresa deixar de publicar.", "dias", "fatura", EMPRESA, true),
  SEGUIDAS_MAX: r("reserva", "Missões seguidas", "Quantas missões seguidas a mesma pessoa pode ter no mesmo lugar. 0 desliga o limite.", "missões", "agora", TODOS),
  SEGUIDAS_ESCOPO: r("reserva", "Onde contam as seguidas", "Conta as missões da mesma unidade ou de todas as unidades da empresa.", "unidade ou empresa", "agora", TODOS, true),
  SEGUIDAS_PAUSA_DIAS: r("reserva", "Pausa depois das seguidas", "Dias inteiros sem missão ali para a conta recomeçar.", "dias", "agora", TODOS, true),
  RESERVA_DIAS: r("reserva", "Janela de reserva", "Quantos dias antes a missão abre para reservar.", "dias", "missao", TODOS),
  CONFIRMA_DE_H: r("reserva", "Confirmação abre", "Quantas horas antes do início a pessoa já pode confirmar a presença.", "h", "reserva", TODOS),
  CONFIRMA_ATE_H: r("reserva", "Confirmação fecha", "Quantas horas antes do início acaba o prazo. Sem confirmar, a pessoa perde o lugar.", "h", "reserva", TODOS),
  CANCELA_ATE_H: r("reserva", "Cancelar sem falta", "Até quantas horas antes do início a pessoa pode cancelar.", "h", "reserva", TODOS),
  SUSPENSAO_DIAS: r("faltas", "Suspensão por falta", "Dias de suspensão na primeira falta, na segunda e assim por diante. O último valor se repete.", "dias", "reserva", TODOS),
  FALTAS_JANELA_DIAS: r("faltas", "Janela das faltas", "As faltas somam dentro destes dias. Depois, a conta zera.", "dias", "reserva", TODOS),
  FALTA_DESFAZER_H: r("faltas", "Prazo para desfazer uma falta", "Quantas horas a loja tem para desfazer uma falta marcada por engano, contadas de quando marcou. Depois, só pelo suporte.", "h", "reserva", EMPRESA),
  SUSPENSAO_SEM_CONFIRMAR_H: r("faltas", "Suspensão de quem não confirma", "Horas de suspensão de quem não confirmou no prazo. 0 desliga: a pessoa só perde o lugar.", "h", "reserva", TODOS, true),
  ENTRADA_ANTES_MIN: r("horas", "Entrada antecipada", "Quantos minutos antes do início o check-in abre.", "min", "missao", TODOS, true),
  SAIDA_ATE_MIN: r("horas", "Saída depois do fim", "Até quantos minutos depois do fim o check-out ainda vale. Depois disso, a pessoa informa os horários e a loja confere.", "min", "missao", TODOS, true),
  TOLERANCIA_MIN: r("horas", "Tolerância", "Até esta diferença, a pessoa recebe o combinado inteiro.", "min", "missao", TODOS, true),
  EXTRA_MAX_H: r("horas", "Hora extra máxima", "Quanto tempo a mais a loja pode pedir em uma missão.", "h", "missao", TODOS, true),
  HORAS_MIN: r("publicar", "Duração mínima", "A menor duração de uma missão.", "h", "missao", EMPRESA, true),
  HORAS_MAX: r("publicar", "Duração máxima", "A maior duração de uma missão.", "h", "missao", EMPRESA, true),
  VAGAS_MAX: r("publicar", "Lugares por missão", "O máximo de pessoas em uma missão.", "lugares", "missao", EMPRESA, true),
  MESES_A_FRENTE: r("publicar", "Antecedência máxima", "Até quantos meses à frente a empresa publica.", "meses", "missao", EMPRESA, true),
  ADICIONAIS: r("publicar", "Adicionais", "Porcentagens que a empresa pode oferecer sobre o valor da hora.", "%", "missao", EMPRESA, true),
  NOTAS_MINIMAS: r("publicar", "Notas mínimas", "Notas que a empresa pode exigir de quem reserva.", "estrelas", "missao", EMPRESA, true),
  PRIMEIRA_PONTUACAO: r("perfil", "Pontuação inicial", "Com quantos pontos uma conta nova começa.", "pontos", "agora", AUTONOMO),
  PERTO_KM: r("perfil", "Aviso de missão perto", "Até quantos quilômetros da pessoa uma missão nova vira o aviso Missão perto de você.", "km", "agora", AUTONOMO, true),
  CARTEIRA_ANALISE_DIAS: r("perfil", "Análise da carteira de trabalho", "Prazo para a equipe responder a carteira enviada.", "dias úteis", "agora", AUTONOMO),
  TURMA_LUGARES: r("perfil", "Lugares por turma", "Com quantos lugares uma turma nova começa. Cada turma pode ter o seu número.", "lugares", "turma", [], true),
  TURMA_CANCELA_ATE_H: r("perfil", "Cancelar a inscrição em turma", "Até quantas horas antes do começo a pessoa pode cancelar e liberar o lugar. 0 é até o começo.", "h", "inscricao", AUTONOMO, true),
  CONVITE_DIAS: r("contas", "Validade do convite", "Quantos dias o gestor convidado tem para aceitar.", "dias", "convite", EMPRESA, true),
  FRAUDE_BLOQUEIA_CONTA: r("contas", "Suspeita de fraude bloqueia reservas da conta toda", "Sim: a pessoa não faz reserva nova em nenhuma função até a equipe confirmar ou limpar o alerta. Não: só fica sem a função do documento. Só vale quando a equipe marca a suspeita.", "sim ou não", "alerta", []),
  FRAUDE_BLOQUEIA_EMPRESA: r("contas", "Suspeita de fraude em documento de empresa bloqueia publicações novas", "Sim: a empresa não publica missão nova até a equipe limpar o alerta. O que já foi publicado, as horas e os pagamentos continuam. Só vale quando a equipe marca a suspeita.", "sim ou não", "alerta", []),
  PROCURADOR_PRECISA_PROCURACAO: r("contas", "Procurador precisa de procuração aprovada para publicar", "Sim: quem abriu a conta da empresa com procuração não publica nem aumenta lugares até a equipe aprovar a procuração. Sócio e gestor convidado não dependem dela. O que já foi publicado, as horas e o saldo continuam.", "sim ou não", "agora", []),
  VERIFICACAO_ENTRA_TURMA: r("contas", "Conta em verificação pode se inscrever em curso presencial", "Não: a pessoa só se inscreve depois que a equipe limpar o alerta. Quem já está inscrito não perde o lugar.", "sim ou não", "inscricao", [], true),
  CHAVE_PIX_RECENTE_DIAS: r("contas", "Alerta de chave Pix trocada", "Por quantos dias depois da troca o Pix da pessoa aparece com alerta, para a equipe conferir antes de pagar. A troca feita depois do pedido sempre aparece. 0 deixa só essa.", "dias", "agora", [], true),
};
export const NOME_DE = { FUNCOES: "Funções e valor da hora", RECEBER: "Dados para receber" };
export const NOME_DO_CAMPO = { chave: "Chave Pix", titular: "Titular", banco: "Banco", instrucao: "Instrução" };
export const MOTIVO_MIN = 3, MOTIVO_MAX = 300;
