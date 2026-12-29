import { ehPresencial, MODO } from "./cursos.js";

/** O que a pessoa lê na missão, no curso que ainda falta. */
export const comoFazer = (curso) => (!ehPresencial(curso) ? "É curto e você faz aqui no aplicativo." : curso.way === MODO.ambos ? "Uma parte é no aplicativo e a outra é presencial. Veja em Cursos." : "É presencial. Veja as turmas em Cursos.");
