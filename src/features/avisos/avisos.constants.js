import { BOTOES } from "../../config/conteudo/avisos.js";

/** Começo da `chave` do aviso de chave Pix trocada: ele já tem o próprio e-mail. */
export const CHAVE_PIX = "chave-pix:";
/**
 * O que cada aviso é. Vem de lib/push/messages.js e lib/push/auto.js do front.
 *   escolha  preferência da pessoa que liga ou desliga; sem ela, o aviso sempre vai (muda o dia da pessoa)
 *   urgente  passa pelo "Não perturbe" e acorda o aparelho
 *   caminho  tela que o toque abre; `null` abre a missão, se houver
 *   botao    o texto inicial de config/conteudo/avisos.js. O que vale é o do aviso, que a equipe troca
 *   horas    por quanto tempo ainda faz sentido entregar
 */
const DO_CODIGO = {
  autonomo: {
    abriu: { urgente: true, caminho: "/missoes", horas: 2 },
    presenca: { escolha: "lembrete", urgente: true, caminho: "", horas: 2 },
    lembrete: { escolha: "lembrete", urgente: true, caminho: "", horas: 2 },
    cancelada: { urgente: true, caminho: "/missoes" },
    maisTempo: { urgente: true, caminho: "", horas: 2 },
    responder: { caminho: "/missoes" },
    horas: { escolha: "pagamentos", caminho: "/ganhos" },
    pix: { escolha: "pagamentos", caminho: "/ganhos" },
    perto: { escolha: "perto", caminho: "/missoes" },
    pontos: { escolha: "comunidade", caminho: "/comunidade" }, // só no sino, e em uma linha
    antecipacao: { escolha: "pagamentos", caminho: "/ganhos" },
    pixVoltou: { urgente: true, caminho: "/ganhos" },
    suspensao: { urgente: true, caminho: "/pausa" },
    camiseta: { urgente: true, caminho: "/camiseta" },
    evento: { urgente: true, caminho: null },
  },
  empresa: {
    vagas: { escolha: "vagas", urgente: true, caminho: "/missoes", permissao: "publicar", horas: 2 },
    desistiu: { escolha: "vagas", urgente: true, caminho: "/missoes" },
    chegou: { escolha: "chegadas", caminho: "" },
    horas: { escolha: "horas", caminho: "/missoes", permissao: "horas" },
    fatura: { escolha: "faturas", caminho: "/faturas?aba=fatura", permissao: "dinheiro" },
    limite: { escolha: "faturas", caminho: "/faturas?aba=gastos", permissao: "dinheiro" },
    recarga: { caminho: "/faturas?aba=saldo", permissao: "dinheiro" },
    saldoBaixo: { escolha: "faturas", caminho: "/faturas?aba=saldo", permissao: "dinheiro" },
    evento: { urgente: true, caminho: null },
  },
};
export const TIPOS = Object.fromEntries(Object.entries(DO_CODIGO).map(([area, tipos]) => [area, Object.fromEntries(Object.entries(tipos).map(([tipo, t]) => [tipo, { ...t, botao: BOTOES[area][tipo] }]))]));
export const AREA = { autonomo: "autonomo", gestor: "empresa", equipe: "equipe" };
export const APLICATIVO = { autonomo: "Ponto União", empresa: "Ponto Empresa", equipe: "Ponto Admin" };
/** Iguais a services/settings.js do front: valem para o que a pessoa nunca mexeu. */
export const PADROES = {
  perto: true, lembrete: true, pagamentos: true, comunidade: true, comprovante: true, antes: "3",
  vagas: true, chegadas: true, horas: true, faturas: true,
  canalApp: true, canalCelular: false, canalEmail: true, canalWhats: false, silencio: false, silencioDe: "22", silencioAte: "7", numero: true,
};
/** Só no celular: no sino a tela já mostra o mesmo, a partir das missões. */
export const SO_CELULAR = { autonomo: ["presenca", "lembrete", "perto", "pix"], empresa: ["vagas"], equipe: [] };
/** Quando são de uma missão, o sino já mostra a situação dela. Mandar de novo repetiria a linha. */
export const DA_MISSAO = { autonomo: ["abriu", "cancelada", "horas", "responder"], empresa: ["chegou", "horas"], equipe: [] };

export const JUNTOS = 3; // acima disto, um aviso só com a conta
export const ESPERAS_MIN = [1, 5, 30, 120]; // [EX] entre uma tentativa e outra
export const POSSE_MIN = 3; // se a API cair no meio do envio, outra pega depois disto
export const APARELHOS_MAX = 10; // [EX] por conta
export const SINO_DIAS = 60;
export const TESTES_MINUTO = 5;
export const TESTE_ESPERA_MS = 5000; // tempo de fechar o aplicativo e ver o aviso chegar
/** Exemplos do botão de teste: que aviso cada um mostra. */
export const EXEMPLOS = {
  autonomo: { presenca: "presenca", abriu: "abriu", horas: "horas-confirmadas", pix: "pix" },
  empresa: { chegou: "chegou", vagas: "vagas", horas: "horas-para-confirmar", fatura: "fatura-perto", recarga: "recarga-confirmada", saldoBaixo: "saldo-baixo" },
};
