import { QueryTypes } from "sequelize";
import { Movimento, Unidade, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";

export async function saldoDe(unidadeId, transaction) {
  const [{ saldo }] = await sequelize.query("SELECT coalesce(sum(centavos), 0)::bigint AS saldo FROM movimentos WHERE unidade_id = :unidadeId", { replacements: { unidadeId }, type: QueryTypes.SELECT, transaction });
  return saldo;
}
/**
 * Lança no livro da unidade. Débito trava a unidade e confere o saldo, para dois gastos juntos não passarem.
 * `chave` única: repetir a mesma ação não lança de novo. `podeFaltar` é para débito que não pode ser recusado.
 */
export async function lancar({ unidadeId, tipo, centavos, por = "", texto, detalhe = "", missaoId, participacaoId, chave, podeFaltar = false }, transaction) {
  if (!centavos) return;
  if (centavos < 0) {
    await Unidade.findByPk(unidadeId, { lock: true, transaction });
    if (!podeFaltar && !(await Movimento.count({ where: { chave }, transaction })) && (await saldoDe(unidadeId, transaction)) + centavos < 0) throw naoPermitido("saldo-insuficiente", "O saldo desta unidade não cobre a missão.");
  }
  await Movimento.bulkCreate([{ unidadeId, tipo, centavos, por, texto, detalhe, missaoId, participacaoId, chave, em: agora() }], { ignoreDuplicates: true, transaction });
}
