/** Partes do aplicativo que a equipe liga e desliga. Desligada, ela recusa o que é novo; ver, terminar e desistir do que já começou continuam. */
import { naoPermitido } from "../utils/app-error.js";
import { regrasAgora } from "../features/regras/regras-ler.service.js";

export const moduloDesligado = () => naoPermitido("modulo-desligado", "Esta parte está desligada no momento.");
/** Pergunta ao banco: a troca vale no pedido seguinte, em todas as cópias da API. */
export const modulo = (nome, erro = moduloDesligado) => async (req, res, next) => next((await regrasAgora()).valores[nome] ? undefined : erro());
