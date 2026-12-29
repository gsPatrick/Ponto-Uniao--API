import { setTimeout as esperar } from "node:timers/promises";
import { env } from "../../config/env.js";
import { criarFila } from "../../utils/pesado.js";
import { log } from "../../utils/log.js";
import { guardarNaCaixa } from "./caixa.js";
import { embutirImagens } from "./imagens.js";
import { CONEXOES, criarSmtp } from "./smtp.js";
export { CONEXOES, semVolta } from "./smtp.js";

/** Só nos testes: o que teria sido enviado, e o erro que o servidor daria. */
export const enviados = [];
export const simular = { erro: null, caixa: false };
/** Sem servidor de e-mail: as mensagens ficam em /caixa-de-entrada. */
export const naCaixa = () => env.EMAIL_MODO === "caixa" || (env.teste && simular.caixa);

/** Na carga: demora como um servidor de verdade, com as mesmas conexões, e não guarda nada. */
const fingir = criarFila(CONEXOES);
let smtp;
const abrir = () => (smtp ??= criarSmtp({ host: env.SMTP_HOST, porta: env.SMTP_PORTA, usuario: env.SMTP_USUARIO, senha: env.SMTP_SENHA, remetente: env.EMAIL_REMETENTE, resposta: env.EMAIL_RESPOSTA, dkim: { chave: env.DKIM_CHAVE, seletor: env.DKIM_SELETOR } }));

/** Manda agora e lança se não der. Quem chama de uma feature usa `features/emails`, que guarda e tenta de novo. */
export async function enviarEmail(mensagem) {
  if (env.teste && env.ENVIO_FINGIDO_MS) return fingir(() => esperar(env.ENVIO_FINGIDO_MS));
  if (env.teste) { if (simular.erro) throw simular.erro; enviados.push(mensagem); return simular.caixa ? guardarNaCaixa(mensagem) : undefined; }
  if (naCaixa()) return guardarNaCaixa(mensagem);
  if (env.EMAIL_MODO === "registro") return void log.info(`E-mail (não enviado, modo registro)\n  Para: ${mensagem.para}\n  Assunto: ${mensagem.assunto}\n  ${mensagem.texto}`);
  await abrir().enviar({ ...mensagem, ...(await embutirImagens(mensagem.html, env.WEB_ORIGENS[0] ?? "")) });
}
/** No modo registro, o e-mail só aparece no log. */
export const emailLigado = env.EMAIL_MODO !== "registro" || env.teste;
/** Usuário, senha e servidor certos? Não manda nada. */
export const conferirEmail = async () => { if (env.EMAIL_MODO === "smtp" && !env.teste) await abrir().conferir(); };
export const fecharEmail = () => { smtp?.fechar(); smtp = undefined; };
