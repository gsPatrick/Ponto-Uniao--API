/**
 * Os avisos de quem ainda não tem a camiseta obrigatória, em `avisos`, e a linha dela no e-mail de cadastro aprovado, em `emails`. O botão dos avisos de camiseta diz para onde leva.
 * O que a equipe já trocou continua valendo. Desfazer não tira os textos: versão de conteúdo não some, e o código antigo ignora o que não conhece.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const CANAIS = { sino: true, celular: true, email: true }, BOTAO = "Ver camiseta";
const NOVOS = {
  "camiseta-pedir": { titulo: "Peça a sua camiseta", texto: "{missao}. A camiseta é obrigatória para fazer o check-in. Escolha o tamanho e como quer receber.", botao: BOTAO, ...CANAIS },
  "camiseta-lembrete": { titulo: "Você ainda não recebeu a camiseta", texto: "{missao}. Sem ela, o check-in não abre. Veja o seu pedido ou fale com o suporte.", botao: BOTAO, ...CANAIS },
};
const LINHA = "Peça a sua camiseta. Ela é obrigatória para fazer o check-in.";
const inicial = async (sql, chave) => (await sql(`SELECT valor FROM conteudos_versoes WHERE chave = '${chave}' AND inicial ORDER BY versao DESC LIMIT 1`))[0][0].valor;
export async function up(sql) {
  const avisos = await inicial(sql, "avisos");
  if (!avisos["camiseta-pedir"]) {
    const novo = { ...avisos, ...NOVOS };
    for (const id of ["camiseta-separada", "camiseta-a-caminho", "camiseta-pronta", "camiseta-entregue", "camiseta-recusada"]) novo[id] = { ...avisos[id], botao: BOTAO };
    novo["camiseta-entregue"].texto = "O seu check-in está liberado. Leve a camiseta quando for trabalhar.";
    await gravarInicial(sql, "avisos", novo, "Entraram os avisos da camiseta obrigatória");
  }
  const emails = await inicial(sql, "emails"), aprovado = emails["cadastro-aprovado"];
  if (aprovado.autonomoCamiseta === undefined) await gravarInicial(sql, "emails", { ...emails, "cadastro-aprovado": { ...aprovado, autonomoCamiseta: LINHA } }, "Entrou a camiseta no e-mail de cadastro aprovado");
}
export async function down() {}
