import { Op } from "sequelize";
import { Arquivo, Auditoria, Camiseta, Conta, sequelize } from "../../models/index.js";
import { conflito, invalido, naoPermitido } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { diaEm } from "../../utils/tempo.js";
import { prepararEnvio } from "../arquivos/arquivos.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { custoDoPedido, prazoDe } from "./camiseta-valor.service.js";

const atual = (contaId, transaction) => Camiseta.findOne({ where: { contaId, estado: { [Op.ne]: "cancelada" } }, transaction });
const paga = (c) => c.valorCentavos > 0;
/** `arquivo`: a foto de quem já tem. `comprovante`: o do Pix de quem pediu. */
export const verCamiseta = (c) => c && { tamanho: c.tamanho, modo: c.modo, estado: c.estado, em: diaEm(c.criadoEm), ...(c.arquivoId && { [c.modo === "foto" ? "arquivo" : "comprovante"]: `/v1/arquivos/${c.arquivoId}/conteudo` }),
  ...(paga(c) && { valor: reais(c.valorCentavos), entrega: reais(c.entregaCentavos), total: reais(c.valorCentavos + c.entregaCentavos) }), ...(prazoDe(c) && { prazo: prazoDe(c) }), ...(c.estado === "recusada" && { motivo: c.motivo }) };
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
const PAPEL_PIX = "camiseta-pix";
const chegou = (contaId, id, papel, transaction) => Arquivo.count({ where: { id, contaId, papel, situacao: "pronto" }, transaction });
/** Reserva o lugar do comprovante do Pix, em foto ou PDF. */
export async function prepararComprovante({ conta }) {
  const c = await atual(conta.id);
  if (c && !TERMINOU.includes(c.estado)) throw jaPedida(c);
  return prepararEnvio(conta.id, PAPEL_PIX);
}
const jaPedida = (c) => (c.estado === "analise" ? emAnalise() : c.estado === "pagamento" ? conflito("ja-pedida", "Já estamos conferindo o Pix da sua camiseta. Não pague de novo.") : conflito("ja-pedida", "Você já tem uma camiseta a caminho."));
/** Com valor, o pedido só entra com o comprovante, e espera a equipe em `pagamento`. Sem valor, vai direto para `pedida`. */
export const pedir = ({ conta, autonomo }, { tamanho, modo, comprovante, total }) => comConta(conta.id, async (c, transaction) => {
  if (c && !TERMINOU.includes(c.estado)) throw jaPedida(c);
  if (!(await conteudoAgora("camiseta", transaction)).valor.tamanhos.some((t) => t.ligado && t.nome === tamanho)) throw invalido("dado-invalido", "Escolha um tamanho.", { campo: "tamanho" });
  if (modo === "entrega" && !autonomo.endereco) throw naoPermitido("sem-endereco", "Você ainda não informou o endereço.", { campo: "modo" });
  const valor = await custoDoPedido(modo, total, transaction), pix = paga(valor);
  if (pix && !(comprovante && await chegou(conta.id, comprovante, PAPEL_PIX, transaction))) throw naoPermitido("falta-comprovante", "Anexe o comprovante do Pix para pedir a camiseta.", { campo: "comprovante" });
  if (c) await guardar(c, transaction);
  return verCamiseta(await Camiseta.create({ contaId: conta.id, tamanho, modo, estado: pix ? "pagamento" : "pedida", ...valor, ...(pix && { arquivoId: comprovante }) }, { transaction }));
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
  if (c && !TERMINOU.includes(c.estado) && (c.estado !== "pedida" || paga(c))) throw jaPedida(c); // o pedido pago não some
  if (!(await chegou(conta.id, arquivo, PAPEL, transaction))) throw naoPermitido("sem-arquivo", "A foto ainda não chegou. Envie de novo.", { campo: "arquivo" });
  if (c?.estado === "pedida") await c.update({ estado: "cancelada" }, { transaction }); else if (c) await guardar(c, transaction);
  return verCamiseta(await Camiseta.create({ contaId: conta.id, tamanho: "", modo: "foto", estado: "analise", arquivoId: arquivo }, { transaction }));
});
/** Cancela enquanto está em `pedida` ou em `analise`. Quem pagou fala com o suporte: há dinheiro para devolver. Entregue ou recusada, só limpa a tela para fazer outro pedido. */
export const cancelar = ({ conta }) => comConta(conta.id, async (c, transaction) => {
  if (!c) return;
  if (TERMINOU.includes(c.estado)) return guardar(c, transaction);
  if (paga(c) && ["pagamento", "pedida"].includes(c.estado)) throw naoPermitido("ja-paga", "Você já enviou o Pix desta camiseta. Para desistir, fale com o suporte.");
  if (!["pedida", "analise"].includes(c.estado)) throw naoPermitido("ja-separada", "A sua camiseta já foi separada, então não dá mais para cancelar.");
  await c.update({ estado: "cancelada" }, { transaction });
});
