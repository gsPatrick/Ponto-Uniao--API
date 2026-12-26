/** As regras para olhar: tudo para a equipe, e para cada público só as dele. */
import { QueryTypes } from "sequelize";
import { mudouNaTela, valoresNaTela } from "../../config/conteudo/regras-em-texto.js";
import { REGRAS_PADRAO } from "../../config/regras.js";
import { origemDaFuncao, regrasDe } from "../../config/regras-versoes.js";
import { sequelize } from "../../models/index.js";
import { carregarRegras } from "../../models/RegraVersao.js";
import { naoExiste } from "../../utils/app-error.js";
import { LIMITES } from "../equipe-apoio/equipe-regras.constants.js";
import { historicoDeRegras, mudancaTela } from "./regras-historico.service.js";
import { regrasAgora } from "./regras-ler.service.js";
import { CATALOGO, GRUPOS, SO_DONO, VALE } from "./regras.constants.js";
import { citadaEm } from "./regras-textos.service.js";

/** Desde quando cada regra tem o valor de hoje. */
const desdeQuando = async () => new Map((await sequelize.query("SELECT DISTINCT ON (m->>'regra') m->>'regra' AS regra, v.versao, v.em FROM regras_versoes v, jsonb_array_elements(v.mudancas) m ORDER BY m->>'regra', v.versao DESC", { type: QueryTypes.SELECT })).map((l) => [l.regra, { versao: l.versao, em: l.em }]));
/** A chave vai inteira: é a tela onde a equipe confere e edita. */
export async function regrasDaEquipe() {
  const { versao, valores } = await regrasAgora();
  const [desde, { itens: [ultima] }] = [await desdeQuando(), await historicoDeRegras({ limite: 1 })];
  const regras = Object.entries(CATALOGO).map(([regra, c]) => ({ regra, ...c, soDono: SO_DONO.includes(regra), quando: VALE[c.vale], ...LIMITES[regra], valor: valores[regra], inicial: REGRAS_PADRAO[regra], desde: desde.get(regra) ?? null, citadaEm: citadaEm(regra) }));
  return { versao, em: ultima.em, por: ultima.por, motivo: ultima.motivo, grupos: GRUPOS, regras, funcoes: valores.FUNCOES, porFuncao: valores.FUNCOES.map((f) => ({ funcao: f.id, regras: origemDaFuncao(valores, f.id) })), funcoesDesde: desde.get("FUNCOES") ?? null, receber: valores.RECEBER, receberDesde: desde.get("RECEBER") ?? null };
}
/** As funções que têm regra própria, só com o que este público pode ver: [{ funcao, nome, regras: [{ regra, nome, unidade, valor, geral }] }]. */
const excecoesDe = (valores, publico) => valores.FUNCOES.filter((f) => f.ativa !== false && f.regras).map((f) => ({
  funcao: f.id, nome: f.nome,
  regras: Object.entries(origemDaFuncao(valores, f.id)).filter(([regra, x]) => x.de === "funcao" && CATALOGO[regra]?.publico.includes(publico)).map(([regra, x]) => ({ regra, nome: CATALOGO[regra].nome, unidade: CATALOGO[regra].unidade, valor: x.valor, geral: x.geral })),
})).filter((f) => f.regras.length);
/** Sem quem trocou, sem motivo e sem os dados para receber. Uma versão antiga serve para mostrar a regra de uma missão já feita. */
export async function regrasDoPublico(publico, versao) {
  const atual = await regrasAgora();
  if (versao > atual.versao) throw naoExiste("Esta versão das regras não existe.");
  if (versao) await carregarRegras([versao]);
  const valores = versao ? regrasDe(versao) : atual.valores, dele = (regra) => CATALOGO[regra]?.publico.includes(publico);
  const linhas = await sequelize.query("SELECT versao, em, mudancas FROM regras_versoes WHERE versao > 1 ORDER BY versao DESC LIMIT 200", { type: QueryTypes.SELECT });
  const mudancas = linhas.map((l) => { const dela = l.mudancas.filter((m) => dele(m.regra)); return { versao: l.versao, em: l.em, mudancas: dela.map(mudancaTela), mudou: mudouNaTela(dela) }; }).filter((l) => l.mudancas.length).slice(0, 20);
  return { versao: versao ?? atual.versao, atual: atual.versao, atualizadaEm: mudancas[0]?.em ?? null, regras: Object.entries(CATALOGO).filter(([regra]) => dele(regra)).map(([regra, c]) => ({ regra, grupo: c.grupo, nome: c.nome, explica: c.explica, unidade: c.unidade, quando: VALE[c.vale], valor: valores[regra] })), funcoes: excecoesDe(valores, publico), valores: valoresNaTela(valores, publico, (regra) => dele(regra) || CATALOGO[regra]?.grupo === "modulos"), mudancas };
}
