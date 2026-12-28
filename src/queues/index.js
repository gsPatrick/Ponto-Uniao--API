/** Tarefas automáticas. O app.js liga quando a API abre a porta; com TAREFAS_NA_API=nao, quem liga é o fila.js, em um processo à parte. */
import { emDia } from "../features/conteudo/conteudo-atual.service.js";
import { escutar } from "../providers/banco-direto/index.js";
import { log } from "../utils/log.js";
import { CANAL_DA_FILA, fila } from "./acordar.js";
import { criarAgendador } from "./agendador.js";
import { TAREFAS } from "./tarefas.js";

const VOLTA_MS = 5000;
let agendador = null, relogio = null, ouvindo = null;

export function iniciarFila() {
  if (agendador) return;
  agendador = criarAgendador(TAREFAS);
  fila.ligada = true;
  const volta = () => emDia().then(() => agendador?.rodar()).catch((e) => log.error({ motivo: e.message }, "a volta das tarefas falhou"));
  const chamada = (nome) => emDia().then(() => agendador?.acordar(nome)).catch((e) => log.error({ tarefa: nome, motivo: e.message }, "a fila não acordou"));
  relogio = setInterval(volta, VOLTA_MS);
  // Sem ouvir, nada se perde: a volta de cinco em cinco segundos continua.
  ouvindo = escutar(CANAL_DA_FILA, chamada, volta).catch((e) => log.warn({ motivo: e.message }, "a fila não ouve os recados; segue só pelo relógio"));
  volta();
}
export async function pararFila() {
  clearInterval(relogio);
  const [atual, parar] = [agendador, ouvindo];
  agendador = null; ouvindo = null; fila.ligada = false;
  await (await parar)?.();
  await atual?.parar();
}
