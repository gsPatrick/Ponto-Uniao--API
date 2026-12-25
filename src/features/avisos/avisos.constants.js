/** Começo da `chave` do aviso de chave Pix trocada: ele já tem o próprio e-mail. */
export const CHAVE_PIX = "chave-pix:";
/**
 * O que cada aviso é. Vem de lib/push/messages.js e lib/push/auto.js do front.
 *   escolha  preferência da pessoa que liga ou desliga; sem ela, o aviso sempre vai (muda o dia da pessoa)
 *   urgente  passa pelo "Não perturbe" e acorda o aparelho
 *   caminho  tela que o toque abre; `null` abre a missão, se houver
 *   horas    por quanto tempo ainda faz sentido entregar
 */
export const TIPOS = {
  autonomo: {
    abriu: { urgente: true, caminho: "/missoes", botao: "Ver missão", horas: 2 },
    presenca: { escolha: "lembrete", urgente: true, caminho: "", botao: "Confirmar", horas: 2 },
    lembrete: { escolha: "lembrete", urgente: true, caminho: "", botao: "Ver missão", horas: 2 },
    cancelada: { urgente: true, caminho: "/missoes", botao: "Ver missões" },
    maisTempo: { urgente: true, caminho: "", botao: "Responder", horas: 2 },
    responder: { caminho: "/missoes", botao: "Responder" },
    horas: { escolha: "pagamentos", caminho: "/ganhos", botao: "Ver ganhos" },
    pix: { escolha: "pagamentos", caminho: "/ganhos", botao: "Ver ganhos" },
    perto: { escolha: "perto", caminho: "/missoes", botao: "Ver missão" },
    antecipacao: { escolha: "pagamentos", caminho: "/ganhos", botao: "Ver ganhos" },
    pixVoltou: { urgente: true, caminho: "/ganhos", botao: "Conferir a chave" },
    suspensao: { urgente: true, caminho: "/pausa", botao: "Ver a suspensão" },
    evento: { urgente: true, caminho: null, botao: "Ver" },
  },
  empresa: {
    vagas: { escolha: "vagas", urgente: true, caminho: "/missoes", botao: "Ver missão", permissao: "publicar", horas: 2 },
    desistiu: { escolha: "vagas", urgente: true, caminho: "/missoes", botao: "Ver missão" },
    chegou: { escolha: "chegadas", caminho: "", botao: "Ver equipe" },
    horas: { escolha: "horas", caminho: "/missoes", botao: "Conferir", permissao: "horas" },
    fatura: { escolha: "faturas", caminho: "/faturas", botao: "Ver fatura", permissao: "dinheiro" },
    limite: { escolha: "faturas", caminho: "/faturas", botao: "Ver gastos", permissao: "dinheiro" },
    recarga: { caminho: "/faturas?aba=saldo", botao: "Ver saldo", permissao: "dinheiro" },
    saldoBaixo: { escolha: "faturas", caminho: "/faturas?aba=saldo", botao: "Recarregar", permissao: "dinheiro" },
    evento: { urgente: true, caminho: null, botao: "Ver" },
  },
};
export const AREA = { autonomo: "autonomo", gestor: "empresa", equipe: "equipe" };
export const APLICATIVO = { autonomo: "Ponto União", empresa: "Ponto Empresa", equipe: "Ponto União" };
/** Iguais a services/settings.js do front: valem para o que a pessoa nunca mexeu. */
export const PADROES = {
  perto: true, lembrete: true, pagamentos: true, comprovante: true, antes: "3",
  vagas: true, chegadas: true, horas: true, faturas: true,
  canalApp: true, canalCelular: false, canalEmail: true, canalWhats: false, silencio: false, silencioDe: "22", silencioAte: "7", numero: true,
};
/** Só no celular: no sino a tela já mostra o mesmo, a partir das missões. */
export const SO_CELULAR = { autonomo: ["presenca", "lembrete", "perto", "pix"], empresa: ["vagas"], equipe: [] };
/** Quando são de uma missão, o sino já mostra a situação dela. Mandar de novo repetiria a linha. */
export const DA_MISSAO = { autonomo: ["abriu", "cancelada", "horas", "responder"], empresa: ["chegou", "horas"], equipe: [] };

export const VALIDADE_HORAS = 24; // [EX] aviso velho demais não sai
export const JUNTOS = 3; // acima disto, um aviso só com a conta
export const ESPERAS_MIN = [1, 5, 30, 120]; // [EX] entre uma tentativa e outra
export const POSSE_MIN = 3; // se a API cair no meio do envio, outra pega depois disto
export const APARELHOS_MAX = 10; // [EX] por conta
export const SINO_DIAS = 60;
export const TESTES_MINUTO = 5;
export const TESTE_ESPERA_MS = 5000; // tempo de fechar o aplicativo e ver o aviso chegar
/** Exemplos do botão de teste. */
export const EXEMPLOS = {
  autonomo: {
    presenca: ["Confirme sua presença", "Operador de caixa, amanhã, 14h às 18h. Sem isso, o lugar é liberado."], abriu: ["Abriu um lugar", "Operador de caixa, amanhã, 14h às 18h. É de quem reservar primeiro."],
    horas: ["A loja confirmou suas horas", "Operador de caixa, amanhã, 14h às 18h. Entra no próximo Pix."], pix: ["Seu Pix foi enviado", "Toque para ver o que entrou nele."],
  },
  empresa: {
    chegou: ["Caio chegou", "Operador de caixa, Centro."], vagas: ["Ainda falta gente", "Operador de caixa, Centro, amanhã, 14h às 18h."],
    horas: ["Horas para confirmar", "Operador de caixa, Centro. A missão terminou."], fatura: ["Fatura em aberto", "Toque para ver e pagar."], recarga: ["Saldo adicionado", "A recarga foi confirmada e já pode ser usada."],
    saldoBaixo: ["Saldo baixo", "Unidade Centro. Recarregue para continuar publicando."],
  },
};
