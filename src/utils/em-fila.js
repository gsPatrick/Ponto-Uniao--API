/** Duas formas de fazer várias leituras. Quem espera na tela usa `juntas`; tarefa do servidor usa `emFila`, que ocupa uma conexão só. */
export const juntas = (fns) => Promise.all(fns.map((fn) => fn()));
export async function emFila(fns) {
  const respostas = [];
  for (const fn of fns) respostas.push(await fn());
  return respostas;
}
