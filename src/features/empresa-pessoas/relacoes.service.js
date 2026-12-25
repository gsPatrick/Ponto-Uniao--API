/** Favoritar e bloquear. PUT liga, DELETE desliga, e repetir não muda: "inverter" se perderia na fila do celular. */
import { QueryTypes } from "sequelize";
import { Auditoria, Relacao, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { mudou } from "../avisos/avisar.service.js";
import { excluiu } from "../participacao/missao-formato.service.js";
import { acharConhecida } from "./pessoas.service.js";

/** A pessoa nunca fica sabendo: o recado vai só para a empresa. */
const mudar = (gestor, contaId, fn) => sequelize.transaction(async (transaction) => {
  // Favoritar e bloquear a mesma pessoa ao mesmo tempo não pode deixar as duas coisas ligadas.
  await sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:chave))", { replacements: { chave: `relacao:${gestor.empresaId}:${contaId}` }, type: QueryTypes.SELECT, transaction });
  const pessoa = await acharConhecida(gestor, contaId, transaction);
  const de = { empresaId: gestor.empresaId, contaId };
  const agora = { favorite: pessoa.favorite, blocked: pessoa.blocked, ...(await fn(pessoa, de, transaction)) };
  await mudou({ empresa: gestor.empresaId, pessoa: contaId }, transaction);
  return { id: contaId, ...agora };
});
const aindaTemConta = (sim, pessoa) => { if (sim && excluiu(pessoa.name)) throw naoPermitido("conta-excluida", "Esta pessoa excluiu a conta."); };
const ligar = (de, tipo, transaction) => Relacao.bulkCreate([{ ...de, tipo }], { ignoreDuplicates: true, transaction });
const desligar = (de, tipo, transaction) => Relacao.destroy({ where: { ...de, tipo }, transaction });

export const favoritar = (gestor, contaId, sim) => mudar(gestor, contaId, async (pessoa, de, transaction) => {
  aindaTemConta(sim, pessoa);
  if (sim && pessoa.blocked) throw naoPermitido("bloqueada", "Esta pessoa está bloqueada. Desbloqueie antes de favoritar.");
  await (sim ? ligar : desligar)(de, "favorito", transaction);
  return { favorite: sim };
});
/** O que já estava reservado continua valendo. */
export const bloquear = (gestor, contaId, sim, ip) => mudar(gestor, contaId, async (pessoa, de, transaction) => {
  aindaTemConta(sim, pessoa);
  await (sim ? ligar : desligar)(de, "bloqueado", transaction);
  if (sim) await desligar(de, "favorito", transaction);
  if (sim !== pessoa.blocked) await Auditoria.create({ contaId: gestor.contaId, acao: sim ? "pessoa.bloquear" : "pessoa.desbloquear", alvo: contaId, detalhe: { empresa: gestor.empresaId }, ip }, { transaction });
  return { blocked: sim, ...(sim && { favorite: false }) };
});
