/** A camiseta é obrigatória para começar a missão. Vale a regra do dia da reserva, e quem diz que a pessoa recebeu é a equipe. */
import { naoPermitido } from "../../utils/app-error.js";
import { regrasDaReserva } from "../participacao/regras-da-reserva.service.js";
import { regrasDe } from "../regras/regras.service.js";

/** Só na entrada. Quem já trabalhou informa as horas do mesmo jeito: ninguém fica sem receber por causa da camiseta. */
export function exigirCamiseta(p, m, autonomo, texto) {
  if (!autonomo.camisetaEm && regrasDaReserva(regrasDe(p.regraVersao, m.funcao)).SHIRT_REQUIRED) throw naoPermitido("sem-camiseta", texto);
}
