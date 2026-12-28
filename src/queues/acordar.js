/** Avisa a fila de que há trabalho novo, em vez de esperar a próxima volta. O pedido só grava e responde: quem faz é a fila, nesta ou em outra cópia da API. */
import { QueryTypes } from "sequelize";
import { env } from "../config/env.js";
import { sequelize } from "../config/database.js";
import { log } from "../utils/log.js";

export const CANAL_DA_FILA = "ponto_fila";
/** `ligada`: há uma fila rodando neste processo. */
export const fila = { ligada: false };
/**
 * `nome` é o de queues/tarefas.js. Chame depois de gravar, ou com a transação: aí o recado só sai se ela valer.
 * `noTeste`: os testes não ligam a fila, então o trabalho é feito aqui mesmo.
 * Recado perdido não perde trabalho: a volta de sempre encontra o que ficou.
 */
export async function acordar(nome, { transaction, noTeste } = {}) {
  if (env.teste && !fila.ligada) return void await noTeste?.();
  const recado = sequelize.query("SELECT pg_notify(:canal, :nome)", { replacements: { canal: CANAL_DA_FILA, nome }, type: QueryTypes.SELECT, transaction });
  await (transaction ? recado : recado.catch((e) => log.warn({ tarefa: nome, motivo: e.message }, "a fila não foi acordada; fica para a próxima volta")));
}
