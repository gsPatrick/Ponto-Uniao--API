import { Ganho } from "../../models/index.js";
import { repasseNovo } from "./repasse-previsto.service.js";

/** Horas confirmadas viram dinheiro a receber. Uma vez só por participação, com o dia do repasse já marcado. */
export const creditar = async (p, centavos, transaction) =>
  Ganho.bulkCreate([{ contaId: p.contaId, participacaoId: p.id, missaoId: p.missaoId, centavos, ...(await repasseNovo(transaction)) }], { ignoreDuplicates: true, transaction });
