/** Abriu lugar em uma missão lotada: avisa quem pediu "Avise-me se abrir". */
import { QueryTypes } from "sequelize";
import { Evento, sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { semAnaliseSql } from "./em-analise.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { montarEvento } from "../avisos/avisos-textos.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";

const POR_VEZ = 100; // o recado do banco (pg_notify) tem tamanho máximo

/**
 * Chame dentro da transação, DEPOIS de liberar o lugar e só se a missão estava lotada.
 * Confere no banco se há mesmo lugar. `menos`: a conta de quem acabou de sair.
 * Grava todos de uma vez: a lista de espera pode ser grande e a missão está travada.
 */
export async function avisarQueAbriu(missao, transaction, { menos = null } = {}) {
  if (missao.canceladaEm || missao.inicioEm <= agora()) return;
  const esperam = await sequelize.query(`
    SELECT l.conta_id AS conta FROM listas_pessoa l JOIN contas c ON c.id = l.conta_id AND c.situacao = 'ativa' AND c.excluida_em IS NULL
    WHERE l.missao_id = $missao AND l.tipo = 'avise' AND l.conta_id IS DISTINCT FROM $menos::uuid
      AND (SELECT count(*) FROM participacoes p WHERE p.missao_id = $missao AND p.situacao NOT IN ('saiu','perdeu')) < (SELECT vagas FROM missoes WHERE id = $missao)
      AND NOT EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = $missao AND p.conta_id = l.conta_id AND p.situacao NOT IN ('saiu','perdeu'))
      AND NOT EXISTS (SELECT 1 FROM relacoes r WHERE r.empresa_id = $empresa AND r.conta_id = l.conta_id AND r.tipo IN ('bloqueado','escondida'))
      AND ${semAnaliseSql("l.conta_id")}`,
  { bind: { missao: missao.id, empresa: missao.empresaId, menos }, type: QueryTypes.SELECT, transaction });
  if (!esperam.length) return;
  const aviso = await montarEvento("abriu", { missao: missaoEscrita(missao) }, transaction);
  await Evento.bulkCreate(esperam.map(({ conta }) => ({ contaId: conta, ...aviso, missaoId: missao.id, em: agora() })), { transaction });
  for (let i = 0; i < esperam.length; i += POR_VEZ) await mudou({ missao: missao.id, contas: esperam.slice(i, i + POR_VEZ).map((e) => e.conta) }, transaction);
}
