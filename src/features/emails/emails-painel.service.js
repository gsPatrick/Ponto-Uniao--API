/** O painel vê como o e-mail fica e manda um de teste, antes de salvar. Os dados são inventados: nada de uma pessoa de verdade. */
import { env } from "../../config/env.js";
import { EMAILS } from "../../config/conteudo/emails.js";
import { contar } from "../../middlewares/limite.js";
import { Auditoria } from "../../models/index.js";
import { emailLigado, enviarEmail } from "../../providers/email/index.js";
import { EXEMPLOS_EMAIL } from "../../templates/email/exemplos.js";
import { AppError } from "../../utils/app-error.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { conferirConteudo } from "../conteudo/conteudos-conferir.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { montarCom } from "./emails-textos.service.js";
import { TESTES_POR_HORA } from "./emails.constants.js";

/** O rodapé não é um e-mail: aparece no primeiro exemplo. */
const exemplosDe = (modelo) => (modelo === "moldura" ? EXEMPLOS_EMAIL.slice(0, 1) : EXEMPLOS_EMAIL.filter((e) => e.modelo === modelo));
const doSite = (dados) => (dados.link ? { ...dados, link: dados.link.replace("http://localhost:3010", env.WEB_ORIGENS[0] ?? "") } : dados);

export const listar = () => ({ itens: Object.entries(EMAILS).map(([modelo, { nome }]) => {
  const exemplos = exemplosDe(modelo);
  return { modelo, nome, grupo: modelo === "moldura" ? "Todos" : exemplos[0].grupo, exemplos: exemplos.map((e, numero) => ({ numero, quando: e.quando, nome: e.extra })) };
}) });

/** `textos`: os que a pessoa está escrevendo, com as mesmas conferências de salvar. Sem eles, os de agora. */
async function montarTodos(modelo, textos) {
  const [atual, remetente, contatos] = await Promise.all(["emails", "remetente", "contatos"].map((chave) => conteudoAgora(chave)));
  const valor = textos ? await conferirConteudo("emails", { ...atual.valor, [modelo]: textos }) : atual.valor;
  return exemplosDe(modelo).map((e, numero) => ({ numero, quando: e.quando, nome: e.extra, remetente: remetente.valor, ...montarCom(e.modelo, doSite(e.dados), valor, contatos.valor) }));
}
export const previa = async (modelo, { textos }) => ({ modelo, itens: await montarTodos(modelo, textos) });

/** Só para o próprio endereço: por aqui ninguém manda um texto qualquer em nome do Ponto União. */
export async function testar(equipe, modelo, { textos, exemplo }, ip) {
  const lista = await montarTodos(modelo, textos), { remetente, assunto, texto, html } = lista[Math.min(exemplo, lista.length - 1)];
  await contar(`email-teste:${equipe.id}`, TESTES_POR_HORA, 3600, "Muitos testes seguidos. Espere um pouco e tente de novo.");
  const pronto = { para: equipe.email, remetente, assunto: `[Teste] ${assunto}`, texto, html };
  try { await enviarEmail(pronto); } catch (e) {
    log.warn({ modelo, codigo: e.code }, "e-mail de teste não saiu");
    throw new AppError(502, "email-nao-saiu", "O e-mail de teste não saiu. Confira a configuração do servidor de e-mail.");
  }
  await Auditoria.create({ contaId: equipe.id, acao: "conteudo.testar-email", alvo: modelo, detalhe: { rascunho: !!textos }, ip, em: agora() });
  return { enviado: emailLigado, para: equipe.email, assunto: pronto.assunto };
}
