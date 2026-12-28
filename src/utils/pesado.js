/** Trabalho que ocupa o processador e a memória, como refazer uma foto: poucos por vez, e os outros esperam. Não chame um dentro do outro. */
export function criarFila(juntos) {
  const espera = [];
  let andando = 0;
  return async (fazer) => {
    if (andando >= juntos) await new Promise((pronto) => { espera.push(pronto); }); else andando += 1;
    // Quem termina passa o lugar direto para o próximo.
    try { return await fazer(); } finally { const proximo = espera.shift(); if (proximo) proximo(); else andando -= 1; }
  };
}
export const umaFoto = criarFila(2);
