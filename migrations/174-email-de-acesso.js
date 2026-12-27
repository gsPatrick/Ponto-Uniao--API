/**
 * `acesso-equipe`, em `emails`: o que a pessoa lê quando um dono dá acesso ao painel. O que a equipe já trocou nos outros e-mails continua valendo.
 * Desfazer não tira o texto: versão de conteúdo não some, e o código antigo o ignora ao ler.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const ID = "acesso-equipe", TEXTO = {
  assunto: "Você tem acesso ao painel", previa: "Crie a sua senha para entrar.", titulo: "Você tem acesso ao painel",
  abertura: "Você agora faz parte da equipe do Ponto União. Toque no botão, digite este e-mail e crie a sua senha com o código que chegar aqui.", botao: "Criar minha senha",
  fim: "Depois, toda vez que entrar, você recebe um código neste e-mail. Não esperava por isto? Ignore: sem a senha, ninguém entra.",
  motivo: "Você recebeu este e-mail porque alguém da equipe do Ponto União deu acesso a este endereço.",
};
export async function up(sql) {
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'emails' AND inicial ORDER BY versao DESC LIMIT 1");
  if (valor[ID] === undefined) await gravarInicial(sql, "emails", { ...valor, [ID]: TEXTO }, "Entrou o e-mail de acesso ao painel");
}
export async function down() {}
