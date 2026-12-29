import { Op } from "sequelize";
import { Arquivo, Auditoria, Camiseta, Conta, sequelize } from "../../models/index.js";
import { conflito, invalido, naoPermitido } from "../../utils/app-error.js";
import { diaEm } from "../../utils/tempo.js";
import { prepararEnvio } from "../arquivos/arquivos.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";

const atual = (contaId, transaction) => Camiseta.findOne({ where: { contaId, estado: { [Op.ne]: "cancelada" } }, transaction });
export const verCamiseta = (c) => c && { tamanho: c.tamanho, modo: c.modo, estado: c.estado, em: diaEm(c.criadoEm), ...(c.arquivoId && { arquivo: `/v1/arquivos/${c.arquivoId}/conteudo` }), ...(c.estado === "recusada" && { motivo: c.motivo }) };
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
const emAnalise = () => conflito("em-analise", "A sua foto já está em análise.");
export const pedir = ({ conta, autonomo }, { tamanho, modo }) => comConta(conta.id, async (c, transaction) => {
  if (c?.estado === "analise") throw emAnalise();
  if (c && !TERMINOU.includes(c.estado)) throw conflito("ja-pedida", "Você já tem uma camiseta a caminho.");
  if (!(await conteudoAgora("camiseta", transaction)).valor.tamanhos.some((t) => t.ligado && t.nome === tamanho)) throw invalido("dado-invalido", "Escolha um tamanho.", { campo: "tamanho" });
  if (modo === "entrega" && !autonomo.endereco) throw naoPermitido("sem-endereco", "Você ainda não informou o endereço.", { campo: "modo" });
  if (c) await guardar(c, transaction);
  return verCamiseta(await Camiseta.create({ contaId: conta.id, tamanho, modo, estado: "pedida" }, { transaction }));
});
const PAPEL = "camiseta";
/** "Já tenho a camiseta", primeiro passo: reserva o lugar da foto. */
export async function prepararFoto({ conta, autonomo }) {
  if (autonomo.camisetaEm) throw naoPermitido("ja-tem", "A sua camiseta já está confirmada.");
  if ((await atual(conta.id))?.estado === "analise") throw emAnalise();
  return prepararEnvio(conta.id, PAPEL);
}
/** Segundo passo, com a foto já guardada: entra na fila da equipe. O pedido que ainda não foi separado sai, porque a pessoa já tem a camiseta. */
export const confirmarFoto = ({ conta, autonomo }, { arquivo }) => comConta(conta.id, async (c, transaction) => {
  if (autonomo.camisetaEm) throw naoPermitido("ja-tem", "A sua camiseta já está confirmada.");
  if (c?.estado === "analise") throw emAnalise();
  if (c && !["pedida", ...TERMINOU].includes(c.estado)) throw conflito("ja-pedida", "Você já tem uma camiseta a caminho.");
  if (!(await Arquivo.count({ where: { id: arquivo, contaId: conta.id, papel: PAPEL, situacao: "pronto" }, transaction }))) throw naoPermitido("sem-arquivo", "A foto ainda não chegou. Envie de novo.", { campo: "arquivo" });
  if (c?.estado === "pedida") await c.update({ estado: "cancelada" }, { transaction }); else if (c) await guardar(c, transaction);
  return verCamiseta(await Camiseta.create({ contaId: conta.id, tamanho: "", modo: "foto", estado: "analise", arquivoId: arquivo }, { transaction }));
});
/** Cancela enquanto está em `pedida` ou em `analise`. Entregue ou recusada, só limpa a tela para fazer outro pedido. */
export const cancelar = ({ conta }) => comConta(conta.id, async (c, transaction) => {
  if (!c) return;
  if (TERMINOU.includes(c.estado)) return guardar(c, transaction);
  if (!["pedida", "analise"].includes(c.estado)) throw naoPermitido("ja-separada", "A sua camiseta já foi separada, então não dá mais para cancelar.");
  await c.update({ estado: "cancelada" }, { transaction });
});
