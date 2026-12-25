/** O que impede de excluir a conta. Cada frase diz o que falta fazer. */
import { QueryTypes } from "sequelize";
import { Empresa, sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { exigirOutroDono } from "../empresa-conta/empresa-gestores.service.js";

const existe = async (sql, replacements, transaction) => (await sequelize.query(`SELECT EXISTS (${sql}) AS sim`, { replacements, type: QueryTypes.SELECT, transaction }))[0].sim;
const EM_ABERTO = "('reservada','confirmada','presente','analise')";
const DO_AUTONOMO = [
  ["missao", "Você tem missão reservada ou em andamento. Termine ou cancele antes.", `SELECT 1 FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = :id AND m.cancelada_em IS NULL AND p.situacao IN ${EM_ABERTO}`],
  ["horas", "Uma loja ainda vai confirmar as suas horas.", "SELECT 1 FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = :id AND m.cancelada_em IS NULL AND p.situacao = 'finalizada' AND p.horas_ok_em IS NULL"],
  ["receber", "Você tem valor a receber. Espere o Pix cair ou antecipe em Ganhos.", `SELECT 1 FROM ganhos WHERE conta_id = :id AND repasse_id IS NULL AND centavos > 0 UNION ALL SELECT 1 FROM repasses WHERE conta_id = :id AND situacao = 'enviando'`],
  ["contestacao", "Um valor que você contestou ainda está em análise.", "SELECT 1 FROM contestacoes WHERE conta_id = :id AND tipo = 'ganho' AND situacao = 'analise'"],
];
const CREDITO = `SELECT 1 FROM contestacoes c WHERE c.empresa_id = :id AND c.tipo = 'fatura' AND c.situacao = 'aceita' AND c.credito_centavos > 0
  AND NOT EXISTS (SELECT 1 FROM fatura_itens u WHERE u.id = c.id) AND NOT EXISTS (SELECT 1 FROM movimentos v WHERE v.chave = 'contestacao:' || c.id)`;
/** Estas impedem até de pedir o encerramento; as outras só fazem esperar. */
export const IMPEDEM = ["missao", "horas"];
const DA_EMPRESA = [
  ["missao", "A empresa tem missão publicada ou em andamento.", "SELECT 1 FROM missoes m WHERE m.empresa_id = :id AND m.cancelada_em IS NULL AND m.fim_em > :agora"],
  ["horas", "Há horas esperando a confirmação da empresa.", "SELECT 1 FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.empresa_id = :id AND m.cancelada_em IS NULL AND (p.situacao = 'analise' OR (p.situacao = 'presente' AND m.fim_em <= :agora) OR (p.situacao = 'finalizada' AND p.horas_ok_em IS NULL))"],
  ["gasto", "A última fatura ainda não fechou.", "SELECT 1 FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.empresa_id = :id AND p.situacao = 'finalizada' AND p.horas_ok_em IS NOT NULL AND p.valor_centavos > 0 AND NOT m.paga_antes AND NOT EXISTS (SELECT 1 FROM fatura_itens i WHERE i.participacao_id = p.id)"],
  ["contestacao", "Uma contestação de fatura ainda está em análise.", "SELECT 1 FROM contestacoes WHERE empresa_id = :id AND tipo = 'fatura' AND situacao = 'analise'"],
  ["credito", "A empresa tem crédito de contestação a receber. O suporte devolve o valor.", CREDITO],
  ["fatura", "Há fatura em aberto.", "SELECT 1 FROM faturas WHERE empresa_id = :id AND situacao = 'aberta'"],
  ["saldo", "A empresa ainda tem saldo. O suporte devolve o valor.", "SELECT 1 FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE u.empresa_id = :id GROUP BY u.id, v.modo HAVING sum(v.centavos) <> 0"],
  ["recarga", "Uma recarga ainda espera a nossa conferência.", "SELECT 1 FROM cobrancas WHERE empresa_id = :id AND fatura_id IS NULL AND situacao IN ('aberta','vencida') AND informada_em IS NOT NULL"],
];
const ULTIMO = "Você é a única pessoa responsável pela empresa. Torne outro gestor Responsável, ou encerre a empresa em Conta.";
async function conferir(lista, id, transaction) {
  const falta = [];
  for (const [chave, texto, sql] of lista) if (await existe(sql, { id, agora: agora() }, transaction)) falta.push({ id: chave, texto });
  return falta;
}
export const pendenciasDaEmpresa = (id, transaction) => conferir(DA_EMPRESA, id, transaction);
/** Sai sem pendência quem não é o último Responsável: a dívida e o saldo são da empresa, que continua. */
export async function pendencias(conta, gestor, transaction) {
  if (conta.tipo === "autonomo") return conferir(DO_AUTONOMO, conta.id, transaction);
  if (!gestor || gestor.removidoEm || gestor.papel !== "dono") return [];
  await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  try { await exigirOutroDono(gestor.empresaId, gestor.id, transaction); return []; } catch (e) { if (e.code !== "unico-responsavel") throw e; }
  return [{ id: "unico-responsavel", texto: ULTIMO }, ...(await pendenciasDaEmpresa(gestor.empresaId, transaction))];
}
