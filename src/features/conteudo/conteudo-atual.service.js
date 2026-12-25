/** O conteúdo que vale agora: o do código, com o que a equipe trocou por cima. */
import { Op, QueryTypes } from "sequelize";
import { EDITAVEL, montar } from "../../config/conteudo/index.js";
import { aplicarLegal } from "../../config/conteudo/legal-meta.js";
import { emTexto, frasesDe } from "../../config/conteudo/regras-em-texto.js";
import { aplicarFuncoes } from "../../config/funcoes.js";
import { aplicarRegras, REGRAS_PADRAO } from "../../config/regras.js";
import { mudancasDesde, mudancasLegais } from "../../config/regras-texto/mudancas.js";
import { preencher, versaoLegal } from "../../config/regras-texto/frases.js";
import { guardar, regrasDe } from "../../config/regras-versoes.js";
import { Conteudo, RegraVersao, sequelize } from "../../models/index.js";
import { resumo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";

const porExtenso = (em) => new Date(em).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
/** Dúvidas e termos com os números de agora. Regra citada que mudou depois do texto sobe a versão dos termos e entra no resumo. */
async function textosDeAgora({ duvidas, legal }, valores, legalEm) {
  const linhas = await RegraVersao.findAll({ where: { versao: { [Op.gt]: 1 }, ...(legalEm && { em: { [Op.gt]: legalEm } }) }, attributes: ["versao", "em", "mudancas"], raw: true });
  const versoes = linhas.map(emTexto), versao = versaoLegal(legal.versao, versoes);
  const deTodos = frasesDe(valores), daEmpresa = frasesDe(valores, "empresa");
  const resumoDe = { autonomo: preencher(legal.mudancas.autonomo, deTodos), empresa: preencher(legal.mudancas.empresa, daEmpresa) };
  const depoisDe = (publico, aceita) => mudancasDesde(publico, aceita, { base: legal.versao, versoes, textos: resumoDe[publico] });
  return { depoisDe, textos: {
    duvidas: { trabalhar: preencher(duvidas.trabalhar, deTodos), empresa: preencher(duvidas.empresa, daEmpresa) },
    legal: {
      versao, data: versao === legal.versao ? legal.data : porExtenso(linhas.find((l) => versao.endsWith(`.${l.versao}`)).em),
      mudancas: { autonomo: [...mudancasLegais("autonomo", versoes), ...resumoDe.autonomo], empresa: [...mudancasLegais("empresa", versoes), ...resumoDe.empresa] },
      textos: preencher(legal.textos, deTodos),
    },
  } };
}
let guardado = { marca: null, versao: 0 };
/** A marca vem do banco: com várias cópias da API no ar, todas trocam juntas. */
async function ler() {
  const [{ marca, versao }] = await sequelize.query("SELECT coalesce(string_agg(chave || extract(epoch FROM atualizado_em), ',' ORDER BY chave), '') || '#' || (SELECT max(versao) FROM regras_versoes) AS marca, (SELECT max(versao) FROM regras_versoes) AS versao FROM conteudos", { type: QueryTypes.SELECT });
  const ano = Number(diaEm(agora()).slice(0, 4));
  if (guardado.marca === marca && guardado.ano === ano) return guardado;
  const linhas = (await Conteudo.findAll()).filter((c) => c.chave in EDITAVEL), trocas = Object.fromEntries(linhas.map((c) => [c.chave, c.valor]));
  const partes = { ...EDITAVEL, ...trocas };
  // Todas as versões novas, e não só a última: registro antigo pode pedir qualquer uma.
  for (const r of await RegraVersao.findAll({ where: { versao: { [Op.gt]: guardado.versao } }, attributes: ["versao", "valores"], raw: true })) guardar(r.versao, r.valores);
  const valores = regrasDe(versao);
  partes.regras = Object.fromEntries(Object.keys(REGRAS_PADRAO).map((k) => [k, valores[k]])); partes.funcoes = valores.FUNCOES;
  const { textos, depoisDe } = await textosDeAgora(partes, valores, linhas.find((l) => l.chave === "legal")?.atualizadoEm);
  // Duas leituras cruzadas: a mais velha não desfaz a mais nova.
  if (versao < guardado.versao) return guardado;
  aplicarRegras(partes.regras); aplicarFuncoes(partes.funcoes); aplicarLegal(textos.legal, depoisDe);
  const tudo = montar({ ...partes, ...textos }, ano);
  guardado = { marca, versao, ano, partes, config: { versao: resumo(JSON.stringify(tudo)).slice(0, 16), ...tudo } };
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
/** Só para os testes, que voltam para a versão 1. */
export const esquecer = () => { guardado = { marca: null, versao: 0 }; visto = 0; };
export const emDia = async () => { if (Date.now() - visto > VALE_MS) await (lendo ??= atualizar().finally(() => { lendo = null; })); };
