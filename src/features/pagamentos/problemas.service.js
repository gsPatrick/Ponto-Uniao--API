/** O que o banco disse e não bate com o que temos. Fica na auditoria, e a equipe resolve. */
import { Auditoria } from "../../models/index.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";

export const PROBLEMA = "pagamento.problema.", RESOLVIDO = "pagamento.resolvido";
/** Aviso repetido não repete o problema. Devolve se é novo. */
export async function anotarProblema(tipo, alvo, detalhe = {}, transaction) {
  const linha = { acao: `${PROBLEMA}${tipo}`, alvo: String(alvo).slice(0, 100) };
  if (await Auditoria.count({ where: linha, transaction })) return false;
  log.error({ tipo, alvo: linha.alvo }, "pagamento que não bate");
  await Auditoria.create({ ...linha, detalhe, em: agora() }, { transaction });
  return true;
}
