/** Cuida de cada item por conta própria: o erro de um não impede os outros. No fim, conta quantos falharam. */
import { ConnectionError } from "sequelize";
import { log } from "./log.js";

const LOTE = 100, SEGUNDOS = 20;
/** Relógio do computador, e não o de `agora()`: mede quanto a tarefa já ocupou o banco. */
const ate = (segundos) => performance.now() + segundos * 1000;

async function cuidar(itens, fn, { juntos, fim }) {
  const fila = [...itens], placar = { feitos: 0, erros: 0, primeiro: "", semBanco: false };
  const trabalhar = async () => {
    while (fila.length && !placar.semBanco && performance.now() < fim) {
      const item = fila.shift();
      try { await fn(item); placar.feitos += 1; } catch (e) {
        placar.erros += 1; placar.primeiro ||= `${e.name}: ${e.message}`; log.error({ motivo: e.message }, "um item da tarefa falhou");
        // Não é defeito do item: insistir com os outros só toma a vez de quem está usando a API.
        if (e instanceof ConnectionError) placar.semBanco = true;
      }
    }
  };
  await Promise.all(Array.from({ length: juntos }, trabalhar));
  return placar;
}
function fechar({ feitos, erros, primeiro }) {
  if (erros) throw new Error(`${erros} de ${erros + feitos} falharam. ${primeiro}`);
  return feitos;
}
/**
 * `juntos` é quantas conexões a tarefa ocupa. São vários grupos de tarefas ao mesmo tempo, e as conexões são as mesmas de quem usa a API.
 * `segundos`: para depois desse tempo. Só para tarefa que procura de novo o que falta: a próxima vez continua.
 */
export const cadaUm = async (itens, fn, { juntos = 2, segundos = Infinity } = {}) => fechar(await cuidar(itens, fn, { juntos, fim: ate(segundos) }));
/**
 * Para lista que pode ficar enorme: um item por vez, em lotes, por pouco tempo. `buscar(ultimo, lote)` devolve os que vêm depois de `ultimo`,
 * sempre na mesma ordem. O que falta fica para a próxima vez, e o item que falha não segura os de trás.
 */
export async function emLotes(buscar, fn, { lote = LOTE, segundos = SEGUNDOS } = {}) {
  const fim = ate(segundos), soma = { feitos: 0, erros: 0, primeiro: "" };
  for (let ultimo = null; performance.now() < fim;) {
    const itens = await buscar(ultimo, lote);
    const p = await cuidar(itens, fn, { juntos: 1, fim });
    soma.feitos += p.feitos; soma.erros += p.erros; soma.primeiro ||= p.primeiro;
    if (p.semBanco || itens.length < lote) break;
    ultimo = itens.at(-1);
  }
  return fechar(soma);
}
