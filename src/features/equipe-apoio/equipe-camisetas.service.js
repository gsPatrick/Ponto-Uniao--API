import { Op } from "sequelize";
import { ESPERA_PIX, ETAPAS_CAMISETA } from "../../config/conteudo/camiseta.js";
import { Auditoria, Autonomo, Camiseta, sequelize } from "../../models/index.js";
import { AppError, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { avisar, mudou } from "../avisos/avisar.service.js";
import { verCamiseta } from "../camiseta/camiseta.service.js";

export const pessoasDe = async (linhas) => new Map((await Autonomo.findAll({ where: { contaId: [...new Set(linhas.map((l) => l.contaId))] }, attributes: ["contaId", "nome", "endereco"] })).map((a) => [a.contaId, a]));
/** `estados`: quantas há em cada etapa, para as abas. `pedidaEm`: com a hora. */
export async function listarCamisetas({ estado, busca = "", limite, cursor }) {
  const nomes = palavras(busca).map((p) => sequelize.literal(`EXISTS (SELECT 1 FROM autonomos n WHERE n.conta_id = "Camiseta"."conta_id" AND ${semAcentoSql("concat_ws(' ', n.nome, 'tamanho ' || \"Camiseta\".\"tamanho\", CASE WHEN \"Camiseta\".\"modo\" = 'foto' THEN 'foto' WHEN \"Camiseta\".\"modo\" = 'entrega' THEN 'receber em casa' ELSE 'retirar' END)")} LIKE ${sequelize.escape(contem(p))})`));
  const { rows, count } = await Camiseta.findAndCountAll({ where: { estado, [Op.and]: nomes }, order: [["criadoEm", "ASC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const [gente, fotos, contagem] = await Promise.all([pessoasDe(rows), fotosParaEquipe(rows.map((c) => c.contaId)), Camiseta.count({ group: ["estado"] })]), quantas = new Map(contagem.map((l) => [l.estado, l.count]));
  return { ...emPartes(rows.map((c) => ({ id: c.id, pedidaEm: c.criadoEm, foto: fotos.get(c.contaId) ?? "", ...verCamiseta(c), de: { id: c.contaId, nome: gente.get(c.contaId)?.nome ?? "" }, ...(c.modo === "entrega" && { endereco: gente.get(c.contaId)?.endereco ?? "" }) })), count, { limite, cursor }), estados: Object.fromEntries(["analise", ESPERA_PIX, ...ETAPAS_CAMISETA, "recusada"].map((e) => [e, quantas.get(e) ?? 0])) };
}
/** Confirmar o Pix leva de `pagamento` a `pedida`. Uma etapa de cada vez: pular deixaria a pessoa sem aviso. Recusar vale até a entrega, e a pessoa lê o motivo. */
export const mudarCamiseta = (equipe, id, { estado, motivo = "" }, ip) => sequelize.transaction(async (transaction) => {
  const c = await Camiseta.findByPk(id, { lock: true, transaction });
  if (!c) throw naoExiste("Não encontramos este pedido.");
  const de = c.estado;
  const foto = c.modo === "foto", pix = de === ESPERA_PIX, aberta = pix || (foto ? de === "analise" : ETAPAS_CAMISETA.slice(0, -1).includes(de));
  const segue = foto ? estado === "entregue" : ETAPAS_CAMISETA.indexOf(estado) === ETAPAS_CAMISETA.indexOf(de) + 1; // a foto aprovada já vale como recebida
  if (!aberta || (estado !== "recusada" && !segue)) throw naoPermitido("etapa", "Este pedido já mudou de etapa. Atualize a página e veja como ficou.");
  await c.update({ estado, motivo }, { transaction });
  if (estado === "entregue") await Autonomo.update({ camisetaEm: agora() }, { where: { contaId: c.contaId, camisetaEm: null }, transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "camiseta.etapa", alvo: c.contaId, detalhe: { de, para: estado, ...(c.valorCentavos > 0 && { valor: reais(c.valorCentavos + c.entregaCentavos) }), ...(motivo && { motivo }) }, ip }, { transaction });
  await avisar({ conta: c.contaId, modelo: pix ? `camiseta-pix-${estado === "recusada" ? "recusado" : "confirmado"}` : foto ? `camiseta-foto-${estado === "entregue" ? "aprovada" : "recusada"}` : `camiseta-${estado === "pronta" && c.modo === "entrega" ? "a-caminho" : estado}`, chave: `camiseta:${id}:${estado}` }, transaction);
  return { id, ...verCamiseta(c) };
});
/** Entregue em mãos, sem pedido, ou marcada por engano. É esta marca que libera o check-in. Repetir não muda nada. */
export const marcarRecebida = (equipe, contaId, { recebeu }, ip) => sequelize.transaction(async (transaction) => {
  const a = await Autonomo.findByPk(contaId, { lock: true, transaction });
  if (!a) throw naoExiste("Não encontramos esta conta.");
  if (!!a.camisetaEm !== recebeu) {
    if (recebeu) await Camiseta.update({ estado: "entregue" }, { where: { contaId, estado: "analise" }, transaction }); // a foto não fica esperando à toa
    await a.update({ camisetaEm: recebeu ? agora() : null }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: recebeu ? "camiseta.recebida" : "camiseta.nao-recebida", alvo: contaId, detalhe: {}, ip }, { transaction });
    if (recebeu) await avisar({ conta: contaId, modelo: "camiseta-entregue", chave: `camiseta-recebida:${contaId}:${a.camisetaEm.getTime()}` }, transaction);
    await mudou({ conta: contaId }, transaction);
  }
  return { id: contaId, camisetaEm: a.camisetaEm };
});
/** Várias de uma vez, da mesma etapa. A que outra pessoa já mudou não impede as outras: volta em `falhas`, com o motivo. */
export async function mudarCamisetas(equipe, { camisetas, estado }, ip) {
  const feitas = [], falhas = [];
  for (const id of new Set(camisetas)) await mudarCamiseta(equipe, id, { estado }, ip).then(() => feitas.push(id), (e) => { if (!(e instanceof AppError)) throw e; falhas.push({ id, motivo: e.code, texto: e.message }); });
  return { feitas, falhas };
}
