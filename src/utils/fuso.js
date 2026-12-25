import { FUSO } from "./tempo.js";

const DO_ESTADO = { AC: "America/Rio_Branco", AM: "America/Manaus", RO: "America/Porto_Velho", RR: "America/Boa_Vista", MT: "America/Cuiaba", MS: "America/Campo_Grande" };
/** O horário da missão é o do lugar. Quem não está na lista segue Brasília. */
export const fusoDoEstado = (uf) => DO_ESTADO[uf] || FUSO;
