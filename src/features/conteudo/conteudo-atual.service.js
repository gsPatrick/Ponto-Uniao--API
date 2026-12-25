/** O conteúdo que vale agora: o do código, com o que a equipe trocou por cima. */
import { QueryTypes } from "sequelize";
import { EDITAVEL, montar } from "../../config/conteudo/index.js";
import { aplicarLegal } from "../../config/conteudo/legal-meta.js";
import { aplicarFuncoes } from "../../config/funcoes.js";
import { aplicarRegras, REGRAS_PADRAO } from "../../config/regras.js";
import { Conteudo, sequelize } from "../../models/index.js";
import { resumo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";

let guardado = { marca: null };
/** A marca vem do banco: com várias cópias da API no ar, todas trocam juntas. */
async function ler() {
  const [{ marca }] = await sequelize.query("SELECT coalesce(string_agg(chave || extract(epoch FROM atualizado_em), ',' ORDER BY chave), '') AS marca FROM conteudos", { type: QueryTypes.SELECT });
  const ano = Number(diaEm(agora()).slice(0, 4));
  if (guardado.marca === marca && guardado.ano === ano) return guardado;
  const trocas = Object.fromEntries((await Conteudo.findAll()).filter((c) => c.chave in EDITAVEL).map((c) => [c.chave, c.valor]));
  const partes = { ...EDITAVEL, ...trocas };
  // Regra criada depois da troca entra com o valor do código.
  partes.regras = { ...REGRAS_PADRAO, ...partes.regras };
  aplicarRegras(partes.regras); aplicarFuncoes(partes.funcoes); aplicarLegal(partes.legal);
  const tudo = montar(partes, ano);
  guardado = { marca, ano, partes, config: { versao: resumo(JSON.stringify(tudo)).slice(0, 16), ...tudo } };
  return guardado;
}
/** O que as outras features leem: cursos, dicas, frases, assuntos… */
export const conteudoAtual = async () => (await ler()).partes;
export const configAtual = async () => (await ler()).config;
const VALE_MS = 5000;
let visto = 0, lendo = null;
/** Relê agora: funções, regras e termos passam a valer nesta cópia da API. */
export async function atualizar() { await ler(); visto = Date.now(); }
/** Antes de cada pedido e de cada volta das tarefas. Pergunta ao banco no máximo a cada cinco segundos. */
export const emDia = async () => { if (Date.now() - visto > VALE_MS) await (lendo ??= atualizar().finally(() => { lendo = null; })); };
