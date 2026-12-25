import { isDeepStrictEqual } from "node:util";
import { Empresa, Missao, Modelo, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { conferirCursos } from "../empresa-missoes/cursos-pedidos.service.js";
import { acharUnidade } from "../empresa-missoes/montar.service.js";
import { MODELOS_MAX } from "./empresa-modelos.constants.js";

/** Modelo de outra unidade serve, mas quem cuida de uma só publica na dela: a tela escolhe a unidade de novo. */
const ver = (m, gestor) => ({ id: m.id, ...m.dados, unit: gestor.unidadeId && m.dados.unit !== gestor.unidadeId ? "" : m.dados.unit });
const doMaisNovo = (gestor, transaction) => Modelo.findAll({ where: { empresaId: gestor.empresaId }, order: [["criadoEm", "DESC"], ["id", "DESC"]], transaction });

/** "Repetir a última": a mais recente de quem está usando, mesmo que seja para daqui a dois meses. */
async function ultimaPublicada(gestor) {
  const m = await Missao.findOne({ where: { empresaId: gestor.empresaId, canceladaEm: null, ...(gestor.unidadeId && { unidadeId: gestor.unidadeId }) }, order: [["criadoEm", "DESC"], ["inicioEm", "ASC"], ["id", "ASC"]] });
  return m && { id: m.id, roleId: m.funcao, unit: m.unidadeId, start: m.inicioMin / 60, hours: m.duracaoMin / 60, seats: m.vagas, perks: m.oferece, bonus: m.adicional, rating: 0, trainings: [], seal: "", ...m.exige };
}
export async function listarModelos(gestor) {
  const itens = (await doMaisNovo(gestor)).map((m) => ver(m, gestor));
  return { itens, proximo: null, total: itens.length, ultima: await ultimaPublicada(gestor) };
}
/** Guardar o mesmo de novo devolve o que já existe. */
export async function guardarModelo(gestor, dados) {
  if (dados.unit) await acharUnidade(gestor, dados.unit);
  await conferirCursos(dados.trainings);
  return sequelize.transaction(async (transaction) => {
    await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const todos = await doMaisNovo(gestor, transaction);
    const igual = todos.find((m) => isDeepStrictEqual(m.dados, dados));
    if (igual) return ver(igual, gestor);
    if (todos.length >= MODELOS_MAX) throw naoPermitido("modelos-demais", `São até ${MODELOS_MAX} modelos. Apague um para guardar outro.`);
    return ver(await Modelo.create({ empresaId: gestor.empresaId, dados }, { transaction }), gestor);
  });
}
export async function apagarModelo(gestor, id) {
  if (!await Modelo.destroy({ where: { id, empresaId: gestor.empresaId } })) throw naoExiste("Não encontramos este modelo.");
}
