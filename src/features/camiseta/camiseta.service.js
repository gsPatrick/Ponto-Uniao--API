import { Op } from "sequelize";
import { Auditoria, Camiseta, Conta, sequelize } from "../../models/index.js";
import { conflito, invalido, naoPermitido } from "../../utils/app-error.js";
import { diaEm } from "../../utils/tempo.js";
import { mudou } from "../avisos/avisar.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";

const atual = (contaId, transaction) => Camiseta.findOne({ where: { contaId, estado: { [Op.ne]: "cancelada" } }, transaction });
export const verCamiseta = (c) => c && { tamanho: c.tamanho, modo: c.modo, estado: c.estado, em: diaEm(c.criadoEm), ...(c.estado === "recusada" && { motivo: c.motivo }) };
/** Pedido que já terminou, bem ou mal: não segura mais o lugar. */
const TERMINOU = ["entregue", "recusada"];
export const camisetaDe = async (contaId, transaction) => verCamiseta(await atual(contaId, transaction));

/** Uma ação por vez em cada conta: dois toques em "Pedir" não viram dois pedidos. */
const comConta = (contaId, fn) => sequelize.transaction(async (transaction) => {
  await Conta.findByPk(contaId, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  const resposta = await fn(await atual(contaId, transaction), transaction);
  await mudou({ conta: contaId }, transaction);
  return resposta;
});
/** O pedido que terminou sai do lugar para caber outro; o registro fica na auditoria. */
async function guardar(c, transaction) {
  const fim = c.estado === "entregue" ? { acao: "camiseta.concluida", campo: "entregueEm" } : { acao: "camiseta.recusada", campo: "recusadaEm" };
  await Auditoria.create({ contaId: c.contaId, acao: fim.acao, alvo: c.contaId, detalhe: { ...verCamiseta(c), [fim.campo]: diaEm(c.atualizadoEm) } }, { transaction });
  await c.destroy({ transaction });
}
export const pedir = ({ conta, autonomo }, { tamanho, modo }) => comConta(conta.id, async (c, transaction) => {
  if (c && !TERMINOU.includes(c.estado)) throw conflito("ja-pedida", "Você já tem uma camiseta a caminho.");
  if (!(await conteudoAgora("camiseta", transaction)).valor.tamanhos.some((t) => t.ligado && t.nome === tamanho)) throw invalido("dado-invalido", "Escolha um tamanho.", { campo: "tamanho" });
  if (modo === "entrega" && !autonomo.endereco) throw naoPermitido("sem-endereco", "Você ainda não informou o endereço.", { campo: "modo" });
  if (c) await guardar(c, transaction);
  return verCamiseta(await Camiseta.create({ contaId: conta.id, tamanho, modo, estado: "pedida" }, { transaction }));
});
/** Cancela enquanto está em `pedida`. Entregue ou recusada, só limpa a tela para fazer outro pedido. */
export const cancelar = ({ conta }) => comConta(conta.id, async (c, transaction) => {
  if (!c) return;
  if (TERMINOU.includes(c.estado)) return guardar(c, transaction);
  if (c.estado !== "pedida") throw naoPermitido("ja-separada", "A sua camiseta já foi separada, então não dá mais para cancelar.");
  await c.update({ estado: "cancelada" }, { transaction });
});
