/** O conteúdo que vale agora, na memória desta cópia da API. Quem grava usa `conteudoAgora`, em conteudos-ler.service.js. */
import { Op, QueryTypes } from "sequelize";
import { EDITAVEL, montar } from "../../config/conteudo/index.js";
import { aplicarCursos } from "../../config/conteudo/cursos.js";
import { aplicarDocumentos } from "../../config/conteudo/documentos.js";
import { avisosNaTela } from "../avisos/avisos-na-tela.js";
import { guardarOferece } from "../../config/conteudo/oferece.js";
import { aplicarRecusas } from "../../config/conteudo/recusas.js";
import { aplicarLegal } from "../../config/conteudo/legal-meta.js";
import { duvidasLigadas, emTexto, frasesDe } from "../../config/conteudo/regras-em-texto.js";
import { aplicarFuncoes } from "../../config/funcoes.js";
import { aplicarRegras, REGRAS_PADRAO } from "../../config/regras.js";
import { mudancaDeDono, mudancasDesde, mudancasLegais } from "../../config/regras-texto/mudancas.js";
import { preencher, versaoLegal } from "../../config/regras-texto/frases.js";
import { guardar, regrasDe } from "../../config/regras-versoes.js";
import { ConteudoVersao, RegraVersao, sequelize } from "../../models/index.js";
import { resumo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { completarConteudo, esquecerConteudos } from "./conteudos-ler.service.js";

const porExtenso = (em) => new Date(em).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
const soDono = ({ razao = "", cnpj = "" } = {}) => ({ razao, cnpj });
/** Trocas de razão social ou CNPJ depois do texto: { versao, em, antes, depois }. Só as que pediam novo aceite, pela regra do dia da troca. */
async function donosDesde(legalVersao) {
  const linhas = await ConteudoVersao.findAll({ where: { chave: "empresa" }, order: [["versao", "ASC"]], attributes: ["versao", "em", "valor"], raw: true });
  const regras = await RegraVersao.findAll({ attributes: ["versao", "em"], order: [["versao", "ASC"]], raw: true });
  const pedia = (em) => regrasDe(regras.findLast((r) => r.versao === 1 || r.em <= em).versao).TROCA_EMPRESA_PEDE_ACEITE;
  return linhas.map((l, i) => ({ versao: l.versao, em: l.em, antes: soDono(linhas[i - 1]?.valor), depois: soDono(l.valor) }))
    .filter((d, i) => i && d.versao > legalVersao && pedia(d.em) && JSON.stringify(d.antes) !== JSON.stringify(d.depois));
}
/** ".4-31": o dia da mais nova entre a regra 4 e a troca de empresa 31. */
function ultimaTroca(sufixo, regras, donos) {
  const [, regra, dono] = /^(?:\.(\d+))?(?:-(\d+))?$/.exec(sufixo);
  return Math.max(...[regras.find((l) => l.versao === Number(regra)), donos.find((l) => l.versao === Number(dono))].filter(Boolean).map((l) => new Date(l.em)));
}
/** Dúvidas e termos com os números de agora. Regra citada, razão social ou CNPJ que mudaram depois do texto sobem a versão dos termos e entram no resumo. */
async function textosDeAgora({ duvidas, legal, contatos, empresa, privacidade }, valores, { em: legalEm, versao: legalVersao }) {
  const linhas = await RegraVersao.findAll({ where: { versao: { [Op.gt]: 1 }, ...(legalEm && { em: { [Op.gt]: legalEm } }) }, attributes: ["versao", "em", "mudancas"], raw: true });
  const versoes = linhas.map(emTexto), donos = await donosDesde(legalVersao), versao = versaoLegal(legal.versao, versoes, donos), dados = { contatos, empresa, privacidade };
  const deTodos = frasesDe(valores, undefined, dados), daEmpresa = frasesDe(valores, "empresa", dados);
  const resumoDe = { autonomo: preencher(legal.mudancas.autonomo, deTodos), empresa: preencher(legal.mudancas.empresa, daEmpresa) };
  const depoisDe = (publico, aceita) => mudancasDesde(publico, aceita, { base: legal.versao, versoes, textos: resumoDe[publico], donos });
  return { depoisDe, textos: {
    duvidas: { trabalhar: preencher(duvidasLigadas(duvidas.trabalhar, valores), deTodos), empresa: preencher(duvidasLigadas(duvidas.empresa, valores), daEmpresa) },
    legal: {
      versao, minuta: legal.minuta, data: versao === legal.versao ? legal.data : porExtenso(ultimaTroca(versao.slice(legal.versao.length), linhas, donos)),
      mudancas: { autonomo: [...mudancaDeDono(donos), ...mudancasLegais("autonomo", versoes), ...resumoDe.autonomo], empresa: [...mudancaDeDono(donos), ...mudancasLegais("empresa", versoes), ...resumoDe.empresa] },
      textos: preencher(legal.textos, deTodos),
    },
  } };
}
let guardado = { marca: null, versao: 0, conteudo: 0 };
/** A marca vem do banco: com várias cópias da API no ar, todas trocam juntas. */
async function ler() {
  const [{ conteudo, versao }] = await sequelize.query("SELECT (SELECT max(versao) FROM conteudos_versoes) AS conteudo, (SELECT max(versao) FROM regras_versoes) AS versao", { type: QueryTypes.SELECT }), marca = `${conteudo}#${versao}`;
  const ano = Number(diaEm(agora()).slice(0, 4));
  if (guardado.marca === marca && guardado.ano === ano) return guardado;
  const linhas = await sequelize.query("SELECT DISTINCT ON (chave) chave, valor, inicial, em, versao FROM conteudos_versoes WHERE versao <= :conteudo ORDER BY chave, versao DESC", { replacements: { conteudo }, type: QueryTypes.SELECT });
  const trocas = Object.fromEntries(linhas.filter((c) => c.chave in EDITAVEL).map((c) => [c.chave, completarConteudo(c.chave, c.valor)])), daLei = linhas.find((l) => l.chave === "legal");
  const partes = { ...EDITAVEL, ...trocas };
  // Todas as versões novas, e não só a última: registro antigo pode pedir qualquer uma.
  for (const r of await RegraVersao.findAll({ where: { versao: { [Op.gt]: guardado.versao } }, attributes: ["versao", "valores"], raw: true })) guardar(r.versao, r.valores);
  const valores = regrasDe(versao);
  partes.regras = Object.fromEntries(Object.keys(REGRAS_PADRAO).map((k) => [k, valores[k]])); partes.funcoes = valores.FUNCOES;
  partes.seguro = preencher(partes.seguro, frasesDe(valores));
  const { textos, depoisDe } = await textosDeAgora(partes, valores, { versao: daLei.versao, em: daLei.inicial ? undefined : daLei.em });
  const oferece = await sequelize.query("SELECT versao, valor->'oferece' AS itens FROM conteudos_versoes WHERE chave = 'opcoes' AND valor->'oferece' IS NOT NULL ORDER BY versao", { type: QueryTypes.SELECT });
  // Duas leituras cruzadas: a mais velha não desfaz a mais nova.
  if (versao < guardado.versao || conteudo < guardado.conteudo) return guardado;
  aplicarRegras(partes.regras); aplicarFuncoes(partes.funcoes); aplicarLegal(textos.legal, depoisDe); aplicarDocumentos(partes.documentos); aplicarRecusas(partes.recusas); aplicarCursos(partes.cursos); guardarOferece(oferece);
  const tudo = { ...montar({ ...partes, ...textos }, ano), avisos: avisosNaTela(partes.avisos) };
  guardado = { marca, versao, conteudo, ano, partes, config: { versao: resumo(JSON.stringify(tudo)).slice(0, 16), ...tudo } };
  return guardado;
}
/** O que as outras features leem: cursos, dicas, frases, assuntos… */
export const conteudoAtual = async () => (await ler()).partes;
export const configAtual = async () => (await ler()).config;
/** Muda quando muda qualquer coisa de GET /v1/config. Sai na base das duas áreas, sem ir ao banco: a leitura do pedido já deixou em dia. */
export const configVersao = () => guardado.config?.versao ?? "";
/** A versão das regras. Há regra que não sai em /v1/config, como a taxa da empresa: só por ela a tela sabe que mudou. */
export const regrasVersao = () => guardado.versao;
const VALE_MS = 5000;
let visto = 0, lendo = null;
/** Relê agora: funções, regras e termos passam a valer nesta cópia da API. */
export async function atualizar() { await ler(); visto = Date.now(); }
/** Só para os testes, que voltam para a versão 1. */
export const esquecer = () => { guardado = { marca: null, versao: 0, conteudo: 0 }; visto = 0; esquecerConteudos(); };
/** Antes de cada pedido e de cada volta das tarefas. Pergunta ao banco no máximo a cada cinco segundos. */
export const emDia = async () => { if (Date.now() - visto > VALE_MS) await (lendo ??= atualizar().finally(() => { lendo = null; })); };
