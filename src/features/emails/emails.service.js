/** Todo e-mail passa por aqui: entra na fila cifrado e sai na hora. A tela não espera o servidor de e-mail. */
import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { Email } from "../../models/index.js";
import { cifrarTexto } from "../../utils/cripto.js";
import { montarEmail } from "../../utils/email-html.js";
import { log } from "../../utils/log.js";
import { daqui } from "../../utils/relogio.js";
import { POSSE_SEG, VALE_MIN } from "./emails.constants.js";
import { entregarUm } from "./emails-fila.service.js";

/** Chame depois da transação: o que não foi gravado não pode ser avisado. Lança só se não entrar na fila. */
export async function mandarEmail(para, modelo, dados = {}, { valeMin = VALE_MIN } = {}) {
  montarEmail(modelo, dados); // dado que falta aparece aqui, e não horas depois na fila
  const email = await Email.create({ id: randomUUID(), modelo, conteudoCifrado: cifrarTexto(JSON.stringify({ para, dados })), tentativas: 1, proximaEm: daqui({ segundos: POSSE_SEG }), venceEm: daqui({ minutos: valeMin }) });
  const envio = entregarUm(email).catch((e) => log.error({ email: email.id, motivo: e.message }, "e-mail fica na fila"));
  if (env.teste) await envio;
}
/** Para o aviso que não pode desfazer o que já aconteceu. */
export const tentarEmail = (...tudo) => mandarEmail(...tudo).catch((e) => log.error({ modelo: tudo[1], motivo: e.message }, "e-mail não entrou na fila"));
