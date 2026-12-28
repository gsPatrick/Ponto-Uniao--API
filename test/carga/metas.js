/**
 * O que cada cenário precisa cumprir. `leve` só confere se o cenário funciona; `cheia` é a que mede.
 * p95 e p99 em ms, contados da hora em que o pedido deveria sair. `erros` é a parte de respostas 5xx ou sem resposta.
 * Lugar a mais, saldo negativo e Pix em dobro não têm margem: um só reprova.
 */
export const TAMANHO = {
  leve: { pessoas: 300, lojas: 20, missoes: 2_000, semanas: 8 },
  cheia: { pessoas: 5_000, lojas: 300, missoes: 40_000, semanas: 26 },
};
export const METAS = {
  "dia-comum": { leve: { porSegundo: 5, segundos: 5 }, cheia: { porSegundo: 40, segundos: 120 }, p95: 300, p99: 800, erros: 0.001 },
  "pico-da-tarde": { leve: { porSegundo: 10, segundos: 5 }, cheia: { porSegundo: 120, segundos: 120 }, p95: 500, p99: 1_500, erros: 0.001 },
  "mesma-missao": { leve: { pessoas: 60, vagas: 7 }, cheia: { pessoas: 500, vagas: 20 }, p95: 5_000, p99: 8_000, erros: 0 },
  "mesma-turma": { leve: { pessoas: 60, lugares: 7, sobram: 3 }, cheia: { pessoas: 500, lugares: 20, sobram: 5 }, p95: 5_000, p99: 8_000, erros: 0 },
  "mesmo-saldo": { leve: { pedidos: 15, cabem: 4 }, cheia: { pedidos: 100, cabem: 30 }, p95: 5_000, p99: 8_000, erros: 0 },
  "repasse-da-semana": { leve: { pessoas: 200, copias: 2 }, cheia: { pessoas: 5_000, copias: 3 }, segundos: 600, erros: 0 },
  "volume-guardado": { leve: { voltas: 3 }, cheia: { voltas: 50 }, p95: 600, p99: 1_500, erros: 0 },
  // 600 missões, 40 unidades, 30 gestores e 1.200 reservas em uma empresa. p50 é a mediana. Passar de 1 segundo é defeito.
  "volume-extremo": { leve: { voltas: 3 }, cheia: { voltas: 30 }, p50: 1_000, erros: 0 },
  // Um aviso para todo mundo, por notificação e e-mail, enquanto as pessoas usam. `codigo`: o código de acesso pedido no meio disso sai em até tantos ms.
  "aviso-para-todos": { leve: { porSegundo: 5, avisos: 1, emails: 50 }, cheia: { porSegundo: 10, avisos: 1, emails: 1_000 }, p95: 500, p99: 1_500, erros: 0.001, codigo: 3_000, porMinuto: 1_000 },
  // Muito além do que uma cópia aguenta: recusar rápido (503) vale; ficar um minuto sem responder, não.
  avalanche: { leve: { porSegundo: 20, segundos: 5 }, cheia: { porSegundo: 300, segundos: 20 }, p95: 9_000, p99: 10_000 },
  // Gente com o aplicativo aberto: cada tela tem o canal ao vivo e lê de novo quando ele chama. `vagaMs`: a vaga mudou e a última tela ficou sabendo.
  "telas-abertas": { leve: { telas: 30, porSegundo: 5, segundos: 10 }, cheia: { telas: 1_000, porSegundo: 20, segundos: 40 }, p95: 500, p99: 1_500, erros: 0.001, vagaMs: 3_000 },
  resistencia: { leve: { porSegundo: 5, segundos: 10 }, cheia: { porSegundo: 40, segundos: 1_800 }, p95: 300, p99: 800, erros: 0.001, piora: 1.5, memoria: 1.5 },
};
