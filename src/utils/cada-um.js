/** Cuida de cada item por conta própria: o erro de um não impede os outros. No fim, conta quantos falharam. */
import { log } from "./log.js";

export async function cadaUm(itens, fn, { juntos = 4 } = {}) {
  const fila = [...itens];
  let feitos = 0, erros = 0, primeiro = "";
  const trabalhar = async () => {
    while (fila.length) {
      const item = fila.shift();
      try { await fn(item); feitos += 1; } catch (e) { erros += 1; primeiro ||= `${e.name}: ${e.message}`; log.error({ motivo: e.message }, "um item da tarefa falhou"); }
    }
  };
  await Promise.all(Array.from({ length: juntos }, trabalhar));
  if (erros) throw new Error(`${erros} de ${erros + feitos} falharam. ${primeiro}`);
  return feitos;
}
