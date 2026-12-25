/** Quanto esperar depois de cada falha, em segundos. Acabou a lista, desiste. */
export const ESPERAS_SEG = [15, 60, 300, 1800, 7200, 21600]; // [EX]
export const POSSE_SEG = 180; // se a API cair no meio do envio, outra pega depois disto
export const VALE_MIN = 3 * 24 * 60; // [EX] e-mail velho demais não sai; o de código vale o tempo do código
export const LOTE = 30;
export const VOLTAS = 20;
export const TESTES_POR_HORA = 20;
