/** Tarefas automáticas. O app.js liga quando a API abre a porta e desliga quando ela encerra. */
import { emDia } from "../features/conteudo/conteudo-atual.service.js";
import { log } from "../utils/log.js";
import { criarAgendador } from "./agendador.js";
import { TAREFAS } from "./tarefas.js";

const VOLTA_MS = 5000;
let agendador = null, relogio = null;

export function iniciarFila() {
  if (agendador) return;
  agendador = criarAgendador(TAREFAS);
  const volta = () => emDia().then(() => agendador?.rodar()).catch((e) => log.error({ motivo: e.message }, "a volta das tarefas falhou"));
  relogio = setInterval(volta, VOLTA_MS);
  volta();
}
export async function pararFila() {
  clearInterval(relogio);
  const atual = agendador;
  agendador = null;
  await atual?.parar();
}
