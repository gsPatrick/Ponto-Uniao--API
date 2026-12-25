import { Ganho } from "../../models/index.js";

/** Horas confirmadas viram dinheiro a receber. Uma vez só por participação. */
export const creditar = (p, centavos, transaction) =>
  Ganho.bulkCreate([{ contaId: p.contaId, participacaoId: p.id, missaoId: p.missaoId, centavos }], { ignoreDuplicates: true, transaction });
