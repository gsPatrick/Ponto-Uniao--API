/** O conteúdo para a equipe olhar: valor, versão, quem trocou, quando e por quê. `regras` e `funcoes` aparecem na lista, mas moram em `regras_versoes`. */
import { QueryTypes } from "sequelize";
import { descreverCampos, GRUPOS_CONTEUDO, LUGARES, NOMES_CONTEUDO } from "../../config/conteudo/campos.js";
import { REGRAS_PADRAO } from "../../config/regras.js";
import { POR_FUNCAO } from "../../config/regras-versoes.js";
import { sequelize } from "../../models/index.js";
import { igual } from "../../utils/conteudo-diferencas.js";
import { emPartes } from "../../utils/paginar.js";
import { chavesDeHoje } from "../equipe-apoio/chaves-do-texto.js";
import { LIMITES_DA_FUNCAO } from "../equipe-apoio/equipe-regras.constants.js";
import { CATALOGO } from "../regras/regras.constants.js";
import { historicoDeRegras, regrasAgora } from "../regras/regras.service.js";
import { conteudoAtual } from "./conteudo-atual.service.js";
import { completarConteudo } from "./conteudos-ler.service.js";

export const deRegra = (chave) => ["regras", "funcoes"].includes(chave);
export async function verRegra(chave) {
  const { versao, valores } = await regrasAgora();
  const valor = chave === "funcoes" ? valores.FUNCOES : Object.fromEntries(Object.keys(REGRAS_PADRAO).map((k) => [k, valores[k]]));
  const { itens: [ultima] } = await historicoDeRegras({ limite: 1, ...(chave === "funcoes" && { regra: "FUNCOES" }) });
  const trocado = !!ultima?.mudancas.length;
  return { chave, valor, versao, trocado, em: trocado ? ultima.em : null, por: trocado ? ultima.por : null, motivo: trocado ? ultima.motivo : "" };
}
const DE_AGORA = `SELECT DISTINCT ON (c.chave) c.chave, c.versao, c.valor, c.inicial, c.em, c.por, c.por_nome, c.motivo, (SELECT i.valor FROM conteudos_versoes i WHERE i.chave = c.chave AND i.inicial ORDER BY i.versao DESC LIMIT 1) AS padrao
  FROM conteudos_versoes c WHERE c.chave IN (:chaves) ORDER BY c.chave, c.versao DESC`;
const tela = (l) => {
  const [grupo, nome] = NOMES_CONTEUDO[l.chave], trocado = !l.inicial && !igual(l.valor, l.padrao);
  return { chave: l.chave, grupo: GRUPOS_CONTEUDO[grupo], nome, valor: completarConteudo(l.chave, l.valor), versao: l.versao, trocado, em: l.inicial ? null : l.em, por: l.inicial ? null : { id: l.por, nome: l.por_nome }, motivo: l.inicial ? "" : l.motivo };
};
const ler = async (chaves) => (await sequelize.query(DE_AGORA, { replacements: { chaves }, type: QueryTypes.SELECT })).map(tela);
export const verConteudo = async (chave) => (deRegra(chave) ? verRegra(chave) : (await ler([chave]))[0]);
export async function listarConteudos() {
  const [itens, regras, funcoes, chaves] = await Promise.all([ler(Object.keys(NOMES_CONTEUDO)), verRegra("regras"), verRegra("funcoes"), chavesDeHoje()]);
  return { itens: [...itens, regras, funcoes], chaves };
}
/** O que cada função tem de seu. `geral` é o valor de agora: campo ausente segue ele. */
const DA_FUNCAO = [
  { campo: "nome", nome: "Nome", tipo: "texto", max: 40 }, { campo: "texto", nome: "Explicação", tipo: "texto", max: 280 },
  { campo: "centavos", nome: "Valor da hora", unidade: "centavos", tipo: "numero", min: 100, max: 100_000, passo: 1 }, { campo: "nota", nome: "Nota que a função exige", tipo: "numero", min: 0, max: 5, passo: 0.1 },
  { campo: "curso", nome: "Pede curso", tipo: "sim-nao" }, { campo: "conquista", nome: "Pede conquista", tipo: "escolha", opcoes: ["confianca", "pontual"] }, { campo: "ativa", nome: "Recebe missões novas", tipo: "sim-nao" },
];
const camposDaFuncao = (valores) => [
  ...DA_FUNCAO.map((c) => ({ ...c, chave: "funcoes", excecao: false })),
  ...POR_FUNCAO.map((regra) => ({ chave: "funcoes", campo: `regras.${regra}`, nome: CATALOGO[regra].nome, ajuda: CATALOGO[regra].explica, unidade: CATALOGO[regra].unidade, tipo: "regra", ...LIMITES_DA_FUNCAO[regra], geral: valores[regra], excecao: true })),
];
/** `semContato`: ninguém tem como falar com a equipe fora do aplicativo. Quem perdeu a senha ou está suspenso fica sem caminho. */
export async function camposDoConteudo() {
  const { contatos } = await conteudoAtual();
  return { campos: descreverCampos(), porFuncao: camposDaFuncao((await regrasAgora()).valores), grupos: Object.values(GRUPOS_CONTEUDO), lugares: Object.entries(LUGARES).map(([id, l]) => ({ id, nome: l.nome })), semContato: !contatos.whatsapp && !contatos.telefone && !contatos.email };
}
/** Da mais nova para a mais velha: o que era, o que ficou, quem trocou e por quê. Os valores iniciais só entram ao pedir uma chave. `valores`: também o conteúdo inteiro, antes e depois, para voltar sem montar pedaço por pedaço. */
export async function historicoDeConteudos({ chave, quem, de, ate, valores, limite = 20, cursor = 0 } = {}) {
  const onde = [chave ? "chave = :chave" : "NOT inicial", quem && "por = :quem", de && "(em AT TIME ZONE 'America/Sao_Paulo')::date >= :de", ate && "(em AT TIME ZONE 'America/Sao_Paulo')::date <= :ate"].filter(Boolean);
  const linhas = await sequelize.query(`SELECT versao, chave, mudancas, inicial, por, por_nome, motivo, em, count(*) OVER ()::int AS total${valores ? ", valor, (SELECT a.valor FROM conteudos_versoes a WHERE a.chave = conteudos_versoes.chave AND a.versao < conteudos_versoes.versao ORDER BY a.versao DESC LIMIT 1) AS era" : ""} FROM conteudos_versoes WHERE ${onde.join(" AND ")} ORDER BY versao DESC LIMIT :limite OFFSET :cursor`,
    { replacements: { chave, quem, de, ate, limite, cursor }, type: QueryTypes.SELECT });
  return emPartes(linhas.map((l) => ({ versao: l.versao, chave: l.chave, nome: NOMES_CONTEUDO[l.chave]?.[1] ?? l.chave, inicial: l.inicial, em: l.em, por: { id: l.por, nome: l.por_nome }, motivo: l.motivo, mudancas: l.mudancas, ...(valores && { valor: completarConteudo(l.chave, l.valor), antes: completarConteudo(l.chave, l.era) }) })), linhas[0]?.total ?? 0, { limite, cursor });
}
