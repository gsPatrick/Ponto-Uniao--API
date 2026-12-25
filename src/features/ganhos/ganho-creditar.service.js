import { Ganho } from "../../models/index.js";
import { repasseNovo } from "./repasse-previsto.service.js";

/** Horas confirmadas viram dinheiro a receber. Uma vez só por participação, com o dia do repasse já marcado. `modo` é o da missão: ele diz de que conta a pessoa recebe. */
export const creditar = async (p, centavos, modo, transaction) =>
  Ganho.bulkCreate([{ contaId: p.contaId, participacaoId: p.id, missaoId: p.missaoId, centavos, modo, ...(await repasseNovo(transaction)) }], { ignoreDuplicates: true, transaction });
