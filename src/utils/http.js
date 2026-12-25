/** Busca um endereço de fora com tempo máximo. Usado só pelos providers. */
export const buscar = (url, { espera = 5000, ...opcoes } = {}) =>
  fetch(url, { ...opcoes, headers: { "User-Agent": "Mozilla/5.0", ...opcoes.headers }, signal: AbortSignal.timeout(espera) });

/** Guarda respostas na memória, com prazo e tamanho máximos. */
export function memoria({ prazoMs, maximo = 2000 }) {
  const guardados = new Map();
  return {
    ler(chave) {
      const g = guardados.get(chave);
      if (!g) return undefined;
      if (g.ate < Date.now()) { guardados.delete(chave); return undefined; }
      return g.valor;
    },
    guardar(chave, valor) {
      if (guardados.size >= maximo) guardados.delete(guardados.keys().next().value);
      guardados.set(chave, { valor, ate: Date.now() + prazoMs });
      return valor;
    },
  };
}
