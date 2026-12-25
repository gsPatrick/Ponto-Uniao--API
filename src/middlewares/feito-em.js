import { FILA_HORAS } from "../config/regras.js";
import { agora } from "../utils/relogio.js";

/**
 * Ação feita sem internet chega depois, com a hora do celular em X-Feito-Em.
 * Só vale no passado e até um dia: fora disso conta a hora de chegada, e `foraDoPrazo` manda para análise.
 */
export function feitoEm(req, res, next) {
  const bruto = req.get("x-feito-em");
  const lido = bruto ? new Date(/^\d+$/.test(bruto) ? Number(bruto) : bruto) : null;
  const idade = lido ? agora() - lido : 0;
  const vale = lido && !Number.isNaN(idade) && idade >= -6e4 && idade <= FILA_HORAS * 36e5;
  req.feito = { em: vale && idade > 0 ? lido : agora(), informado: lido && !Number.isNaN(idade) ? lido : null, foraDoPrazo: !!bruto && !vale };
  next();
}
