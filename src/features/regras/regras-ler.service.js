/** Que regra vale agora, lida do banco a cada pergunta. */
import { QueryTypes } from "sequelize";
import { regrasDe } from "../../config/regras-versoes.js";
import { sequelize } from "../../models/index.js";
import { emDia, regrasVersao } from "../conteudo/conteudo-atual.service.js";
import { carregarRegras } from "../../models/RegraVersao.js";

const daTransacao = new WeakMap();
async function ler(transaction) {
  const [{ versao }] = await sequelize.query("SELECT max(versao) AS versao FROM regras_versoes", { type: QueryTypes.SELECT, transaction });
  await carregarRegras([versao], transaction);
  return { versao, valores: regrasDe(versao) };
}
/** Só para MOSTRAR, em tela que abre a toda hora: a da memória, com até cinco segundos. Quem decide, grava ou recusa usa `regrasAgora`. */
export async function regrasParaMostrar() { await emDia(); const versao = regrasVersao(); return { versao, valores: regrasDe(versao) }; }
/**
 * { versao, valores }. Toda ação nova que grava usa esta, dentro da transação, e guarda `regraVersao: versao`.
 * Na mesma transação a resposta é sempre a mesma: a regra trocada no meio não mistura X com Y em um registro só.
 */
export function regrasAgora(transaction) {
  if (!transaction) return ler();
  if (!daTransacao.has(transaction)) {
    const lendo = ler(transaction);
    lendo.catch(() => daTransacao.delete(transaction));
    daTransacao.set(transaction, lendo);
  }
  return daTransacao.get(transaction);
}
