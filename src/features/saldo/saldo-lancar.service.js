import { QueryTypes } from "sequelize";
import { Missao, Movimento, Unidade, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";

export const MODOS = ["manual", "automatico"];
/** Sem `modo`, a soma das duas partes: é o que a empresa vê. Para gastar, pergunte pela parte: o dinheiro de uma não está na conta da outra. */
export async function saldoDe(unidadeId, transaction, modo) {
  const [{ saldo }] = await sequelize.query(`SELECT coalesce(sum(centavos), 0)::bigint AS saldo FROM movimentos WHERE unidade_id = :unidadeId ${modo ? "AND modo = :modo" : ""}`, { replacements: { unidadeId, modo }, type: QueryTypes.SELECT, transaction });
  return saldo;
}
/** { manual, automatico }, em centavos. */
export async function partesDoSaldo(unidadeId, transaction) {
  const linhas = await sequelize.query("SELECT modo, sum(centavos)::bigint AS saldo FROM movimentos WHERE unidade_id = :unidadeId GROUP BY modo", { replacements: { unidadeId }, type: QueryTypes.SELECT, transaction });
  return Object.fromEntries(MODOS.map((m) => [m, linhas.find((l) => l.modo === m)?.saldo ?? 0]));
}
/**
 * A missão segue o dinheiro que a paga, e não a regra de hoje. Sai inteira de uma parte: a antiga primeiro, se cobrir tudo.
 * `falta`: o texto para a tela quando nenhuma cobre sozinha.
 */
export function parteQueCobre({ manual, automatico }, total) {
  if (manual >= total) return { modo: "manual", falta: null };
  if (automatico >= total) return { modo: "automatico", falta: null };
  const dividido = manual > 0 && automatico > 0 && manual + automatico >= total;
  return { modo: "manual", falta: dividido ? "O saldo desta unidade está em duas partes, e nenhuma cobre a missão sozinha. Recarregue, ou publique com menos dias ou menos lugares." : "O saldo desta unidade não cobre a missão." };
}
/**
 * Lança no livro da unidade. Débito trava a unidade e confere o saldo, para dois gastos juntos não passarem.
 * `chave` única: repetir a mesma ação não lança de novo. `podeFaltar` é para débito que não pode ser recusado.
 * `modo`: a parte do saldo. Com `missaoId`, é sempre a da missão.
 */
export async function lancar({ unidadeId, tipo, centavos, por = "", texto, detalhe = "", missaoId, participacaoId, chave, podeFaltar = false, modo }, transaction) {
  if (!centavos) return;
  const parte = missaoId ? (await Missao.findByPk(missaoId, { attributes: ["modo"], transaction })).modo : modo ?? "manual";
  if (centavos < 0) {
    await Unidade.findByPk(unidadeId, { lock: true, transaction });
    if (!podeFaltar && !(await Movimento.count({ where: { chave }, transaction })) && (await saldoDe(unidadeId, transaction, parte)) + centavos < 0) throw naoPermitido("saldo-insuficiente", "O saldo desta unidade não cobre a missão.");
  }
  await Movimento.bulkCreate([{ unidadeId, tipo, centavos, por, texto, detalhe, missaoId, participacaoId, chave, modo: parte, em: agora() }], { ignoreDuplicates: true, transaction });
}
