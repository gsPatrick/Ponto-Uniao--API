import { isDeepStrictEqual } from "node:util";
import { ofereceLigado } from "../../config/conteudo/oferece.js";
import { Empresa, Missao, Modelo, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { conferirOferece } from "../conteudo/listas.service.js";
import { conferirCursos } from "../empresa-missoes/cursos-pedidos.service.js";
import { acharUnidade } from "../empresa-missoes/montar.service.js";
import { conferirForma } from "../empresa-missoes/forma-da-missao.service.js";
import { baseDaMissao, faixaNaTela, valorDaHora, valorDeNovo } from "../empresa-missoes/valor-da-hora.service.js";
import { daFuncao, funcaoNaRegra, regrasAgora, regrasDe, regrasParaMostrar } from "../regras/regras.service.js";
import { reais } from "../../utils/horas.js";
import { MODELOS_MAX } from "./empresa-modelos.constants.js";

const semVisto = ({ seen, ...dados }) => dados;
/** `pay`: o valor da hora pela regra de agora, e se mudou desde que o modelo foi guardado. Modelo antigo não tem o valor daquele dia: usa o de hoje, sem aviso. */
function valorAgora(valores, { roleId, rate, seen }) {
  const antes = Math.round((rate ?? seen ?? 0) * 100) || funcaoNaRegra(valores, roleId)?.centavos;
  return antes ? valorDeNovo(valores, daFuncao(valores, roleId), roleId, { antes, escolhido: rate !== undefined }) : null;
}
/** Modelo de outra unidade serve, mas quem cuida de uma só publica na dela: a tela escolhe a unidade de novo. */
const ver = (m, gestor, valores) => ({ id: m.id, ...semVisto(m.dados), perks: ofereceLigado(m.dados.perks), pay: valorAgora(valores, m.dados), unit: gestor.unidadeId && m.dados.unit !== gestor.unidadeId ? "" : m.dados.unit });
const doMaisNovo = (gestor, transaction) => Modelo.findAll({ where: { empresaId: gestor.empresaId }, order: [["criadoEm", "DESC"], ["id", "DESC"]], transaction });

/** "Repetir a última": a mais recente de quem está usando, mesmo que seja para daqui a dois meses. */
async function ultimaPublicada(gestor, valores) {
  const m = await Missao.findOne({ where: { empresaId: gestor.empresaId, canceladaEm: null, ...(gestor.unidadeId && { unidadeId: gestor.unidadeId }) }, order: [["criadoEm", "DESC"], ["inicioEm", "ASC"], ["id", "ASC"]] });
  if (!m) return null;
  const antes = baseDaMissao(m), escolhido = antes !== funcaoNaRegra(regrasDe(m.regraVersao), m.funcao)?.centavos;
  return { id: m.id, ...(escolhido && { rate: reais(antes) }), pay: valorDeNovo(valores, daFuncao(valores, m.funcao), m.funcao, { antes, escolhido }), roleId: m.funcao, unit: m.unidadeId, start: m.inicioMin / 60, hours: m.duracaoMin / 60, seats: m.vagas, perks: ofereceLigado(m.oferece), bonus: m.adicional, rating: 0, trainings: [], seal: "", ...m.exige };
}
export async function listarModelos(gestor) {
  const { valores } = await regrasParaMostrar();
  const itens = (await doMaisNovo(gestor)).map((m) => ver(m, gestor, valores));
  return { itens, proximo: null, total: itens.length, ultima: await ultimaPublicada(gestor, valores) };
}
/** Guardar o mesmo de novo devolve o que já existe. */
export async function guardarModelo(gestor, { rate, ...dados }) {
  if (dados.unit) await acharUnidade(gestor, dados.unit);
  await conferirCursos(dados.trainings);
  return sequelize.transaction(async (transaction) => {
    await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const { valores } = await regrasAgora(transaction);
    conferirForma(dados, valores);
    await conferirOferece(dados.perks, "perks", transaction);
    const valor = valorDaHora(funcaoNaRegra(valores, dados.roleId), daFuncao(valores, dados.roleId), rate === undefined ? null : Math.round(rate * 100));
    if (valor.recusa) throw naoPermitido("valor-da-hora", valor.erro, { campo: "rate", pay: faixaNaTela(valor) });
    if (valor.centavos !== valor.tabela) dados.rate = rate; // só o que a empresa escolheu: o da tabela acompanha a regra
    const todos = await doMaisNovo(gestor, transaction);
    const igual = todos.find((m) => isDeepStrictEqual(semVisto(m.dados), dados));
    if (igual) return ver(igual, gestor, valores);
    if (todos.length >= MODELOS_MAX) throw naoPermitido("modelos-demais", `São até ${MODELOS_MAX} modelos. Apague um para guardar outro.`);
    return ver(await Modelo.create({ empresaId: gestor.empresaId, dados: { ...dados, seen: reais(valor.centavos) } }, { transaction }), gestor, valores);
  });
}
export async function apagarModelo(gestor, id) {
  if (!await Modelo.destroy({ where: { id, empresaId: gestor.empresaId } })) throw naoExiste("Não encontramos este modelo.");
}
