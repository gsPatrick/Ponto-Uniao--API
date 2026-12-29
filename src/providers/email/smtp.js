/** Conversa com o servidor SMTP. Não conhece as nossas regras: recebe uma mensagem pronta e manda. */
import nodemailer from "nodemailer";

export const CONEXOES = 3;
/** Nesta máquina ou na rede interna do servidor: o nome de um serviço vizinho não tem ponto, e a internet não chega nele. */
export const interno = (host) => host === "127.0.0.1" || /^[a-z0-9][a-z0-9_-]*$/i.test(host);

/** 465 já abre com TLS; as outras portas começam abertas e sobem para TLS. Sem TLS, só na própria máquina. */
export function criarSmtp({ host, porta, usuario, senha, remetente, resposta, dkim }) {
  const dominio = remetente.match(/@([^>\s]+)/)?.[1] ?? "localhost";
  const transporte = nodemailer.createTransport({
    host, port: porta, secure: porta === 465, requireTLS: porta !== 465 && !interno(host), ignoreTLS: interno(host), tls: { minVersion: "TLSv1.2" },
    ...(dkim?.chave && { dkim: { domainName: dominio, keySelector: dkim.seletor, privateKey: Buffer.from(dkim.chave, "base64").toString("utf8") } }),
    ...(usuario && { auth: { user: usuario, pass: senha } }),
    pool: true, maxConnections: CONEXOES, maxMessages: 50, connectionTimeout: 15e3, greetingTimeout: 15e3, socketTimeout: 45e3,
    disableFileAccess: true, disableUrlAccess: true, // o conteúdo nunca faz o servidor ler arquivo nem abrir endereço
  });
  // O nome vem do painel; o endereço é do servidor, porque o domínio precisa estar autorizado.
  const [, nome = "", endereco] = remetente.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/) ?? [null, "", remetente.trim()];
  return {
    enviar: ({ id, para, assunto, texto, html, anexos = [], remetente: quem }) => transporte.sendMail({
      from: { name: quem?.nome || nome, address: endereco }, to: { name: "", address: para }, subject: assunto, text: texto, html, attachments: anexos, ...((quem?.resposta || resposta) && { replyTo: quem?.resposta || resposta }),
      // A mesma mensagem mandada de novo leva o mesmo número. `Auto-Submitted` evita resposta automática de férias.
      ...(id && { messageId: `<${id}@${dominio}>` }), headers: { "Auto-Submitted": "auto-generated" },
    }),
    conferir: () => transporte.verify(),
    fechar: () => transporte.close(),
  };
}
/** O endereço não existe ou foi recusado: insistir só prejudica a reputação de quem envia. */
export const semVolta = (e) => e.code === "EENVELOPE" && (e.command === "RCPT TO" ? !(e.responseCode < 500) : /recipient/i.test(e.message));
