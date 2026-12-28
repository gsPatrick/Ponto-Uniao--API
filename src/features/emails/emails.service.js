/** Todo e-mail passa por aqui: entra na fila cifrado, e quem manda é a fila. O pedido não fala com o servidor de e-mail. */
import { randomUUID } from "node:crypto";
import { Email } from "../../models/index.js";
import { acordar } from "../../queues/acordar.js";
import { cifrarTexto } from "../../utils/cripto.js";
import { montarEmail } from "../../utils/email-html.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";
import { COM_PRESSA_MIN, COMUM, NA_FRENTE, VALE_MIN } from "./emails.constants.js";
import { entregarEmails } from "./emails-fila.service.js";

const POR_VEZ = 500;
/** Muitos de uma vez, em poucas gravações: [{ para, modelo, dados }]. Chame depois da transação: o que não foi gravado não pode ser avisado. */
export async function mandarEmails(lista, { valeMin = VALE_MIN } = {}) {
  if (!lista.length) return;
  const linhas = lista.map(({ para, modelo, dados = {}, conta }) => {
    montarEmail(modelo, dados); // dado que falta aparece aqui, e não horas depois na fila
    return { id: randomUUID(), modelo, conteudoCifrado: cifrarTexto(JSON.stringify({ para, dados, conta })), prioridade: valeMin <= COM_PRESSA_MIN ? NA_FRENTE : COMUM, proximaEm: agora(), venceEm: daqui({ minutos: valeMin }) };
  });
  for (let i = 0; i < linhas.length; i += POR_VEZ) await Email.bulkCreate(linhas.slice(i, i + POR_VEZ));
  await acordar("emails", { noTeste: () => entregarEmails(linhas.map((l) => l.id)) });
}
/** Lança só se não entrar na fila. */
/** `conta`: de quem é, quando se sabe. É o que separa duas contas com o mesmo e-mail na caixa de entrada. */
export const mandarEmail = (para, modelo, dados, { conta, ...opcoes } = {}) => mandarEmails([{ para, modelo, dados, conta }], opcoes);
/** Para o aviso que não pode desfazer o que já aconteceu. */
const semParar = (modelo) => (e) => log.error({ modelo, motivo: e.message }, "e-mail não entrou na fila");
export const tentarEmail = (...tudo) => mandarEmail(...tudo).catch(semParar(tudo[1]));
export const tentarEmails = (lista) => mandarEmails(lista).catch(semParar(lista[0]?.modelo));
