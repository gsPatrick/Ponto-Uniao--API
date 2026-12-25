import { kmEntre } from "../../utils/distancia.js";

/** Posição no check-in: só com autorização da pessoa, só no histórico. Serve de prova se houver disputa. */
export const ondeEstava = (conta, m, posicao) => (posicao && conta.preferencias.localizacao !== "nunca" ? { posicao, kmDaLoja: kmEntre(posicao, m) } : {});
