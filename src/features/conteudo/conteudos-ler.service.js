/**
 * Que conteúdo vale agora, e o que valia em um registro antigo. Contrato: Maturacao/16-tudo-editavel.md.
 *   mostrar agora                 (await conteudoAtual())[chave], em conteudo-atual.service.js: já está na memória
 *   ação nova que grava           const { versao, valor } = await conteudoAgora(chave, transaction)
 *   registro que já existe        await conteudoDe(chave, registro.conteudoVersao)
 * Registro novo fica com a versão de agora sozinho: a coluna `conteudo_versao` tem esse padrão no banco.
 */
import { QueryTypes } from "sequelize";
import { EDITAVEL } from "../../config/conteudo/index.js";
import { exigenciaInicial } from "../../config/conteudo/documentos.js";
import { sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";

const solto = (v) => v && typeof v === "object" && !Array.isArray(v);
/** Campo criado depois daquela versão entra com o valor inicial. Nos e-mails e nos avisos, também o texto novo de um modelo que já existia. */
const DOIS_NIVEIS = ["emails", "avisos", "papeis", "comunidade"];
/** Antes da migração 109, documento só ligava e desligava. */
const comUso = (area, { ligado, ...d }) => ({ ...d, uso: d.uso ?? (ligado === false ? "desligado" : exigenciaInicial(area, d.id)) });
export const completarConteudo = (chave, valor) => {
  if (!solto(valor)) return valor;
  if (chave === "documentos") return Object.fromEntries(Object.entries(valor).map(([area, l]) => [area, l.map((d) => comUso(area, d))]));
  const inicial = EDITAVEL[chave], tudo = { ...inicial, ...valor };
  if (chave === "comunidade") delete tudo.reacoes; // virou ponto na migração 133
  return DOIS_NIVEIS.includes(chave) ? Object.fromEntries(Object.entries(tudo).map(([k, v]) => [k, solto(v) ? { ...inicial[k], ...v } : v])) : tudo;
};
const conferirChave = (chave) => { if (!Object.hasOwn(EDITAVEL, chave) || ["regras", "funcoes"].includes(chave)) throw new Error(`"${chave}" não está em conteudos_versoes. Regras e funções: regrasAgora e regrasDe.`); };
const linha = async (sql, replacements, transaction) => (await sequelize.query(`SELECT versao, valor, inicial, em FROM conteudos_versoes WHERE chave = :chave ${sql} LIMIT 1`, { replacements, type: QueryTypes.SELECT, transaction }))[0];
const pronta = (chave, l) => ({ ...l, valor: completarConteudo(chave, l.valor) });

const daTransacao = new WeakMap();
/** { versao, valor, inicial, em }, lido do banco. Na mesma transação a resposta é sempre a mesma. */
export async function conteudoAgora(chave, transaction) {
  conferirChave(chave);
  const ler = async () => pronta(chave, await linha("ORDER BY versao DESC", { chave }, transaction));
  if (!transaction) return ler();
  if (!daTransacao.has(transaction)) daTransacao.set(transaction, new Map());
  const lidas = daTransacao.get(transaction);
  if (!lidas.has(chave)) { const lendo = ler(); lendo.catch(() => lidas.delete(chave)); lidas.set(chave, lendo); }
  return lidas.get(chave);
}
/** O valor em um momento que já passou: a ação feita sem internet vale pelo que a pessoa via. */
export async function conteudoEm(chave, quando, transaction) {
  conferirChave(chave);
  return pronta(chave, (await linha("AND em <= :quando ORDER BY versao DESC", { chave, quando }, transaction)) ?? (await linha("ORDER BY versao", { chave }, transaction)));
}
/** O número de agora, que vale para todas as chaves. É o que um registro guarda. */
export const versaoDoConteudo = async (transaction) => (await sequelize.query("SELECT max(versao) AS versao FROM conteudos_versoes", { type: QueryTypes.SELECT, transaction }))[0].versao;
/** Versão não muda nem some: o que já foi lido fica guardado. */
const guardadas = new Map(), MAX = 500;
/** O valor daquela chave quando a versão era aquela. Chave criada depois do registro: o primeiro valor dela. */
export async function conteudoDe(chave, versao, transaction) {
  conferirChave(chave);
  if (!Number.isInteger(versao)) throw new Error(`O registro veio sem conteudoVersao ao pedir "${chave}".`);
  const nome = `${chave}@${versao}`;
  if (!guardadas.has(nome)) {
    const l = (await linha("AND versao <= :versao ORDER BY versao DESC", { chave, versao }, transaction)) ?? (await linha("ORDER BY versao", { chave }, transaction));
    if (guardadas.size >= MAX) guardadas.delete(guardadas.keys().next().value);
    guardadas.set(nome, pronta(chave, l).valor);
  }
  return structuredClone(guardadas.get(nome));
}
/** Uma troca exata daquela chave, para olhar ou voltar a ela. */
export async function trocaExata(chave, versao) {
  const l = await linha("AND versao = :versao", { chave, versao });
  if (!l) throw naoExiste("Esta versão não existe.");
  return pronta(chave, l);
}
/** Só para os testes, que voltam para os valores iniciais. */
export const esquecerConteudos = () => guardadas.clear();
