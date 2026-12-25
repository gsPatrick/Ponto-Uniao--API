import { ETAPAS_CAMISETA } from "../../config/conteudo/camiseta.js";
import { Auditoria, Autonomo, Camiseta, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { emPartes } from "../../utils/paginar.js";
import { avisar } from "../avisos/avisar.service.js";
import { verCamiseta } from "../camiseta/camiseta.service.js";

export const pessoasDe = async (linhas) => new Map((await Autonomo.findAll({ where: { contaId: [...new Set(linhas.map((l) => l.contaId))] }, attributes: ["contaId", "nome", "endereco"] })).map((a) => [a.contaId, a]));
export async function listarCamisetas({ estado, limite, cursor }) {
  const { rows, count } = await Camiseta.findAndCountAll({ where: { estado }, order: [["criadoEm", "ASC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const gente = await pessoasDe(rows);
  return emPartes(rows.map((c) => ({ id: c.id, ...verCamiseta(c), de: { id: c.contaId, nome: gente.get(c.contaId)?.nome ?? "" }, ...(c.modo === "entrega" && { endereco: gente.get(c.contaId)?.endereco ?? "" }) })), count, { limite, cursor });
}
const NOVA = {
  separada: () => ["Sua camiseta foi separada", "Acompanhe em Camiseta."],
  pronta: (c) => (c.modo === "entrega" ? ["Sua camiseta está a caminho", "Ela vai para o seu endereço."] : ["Sua camiseta está pronta", "Veja em Camiseta como retirar."]),
  entregue: () => ["Camiseta entregue", "Use quando quiser."],
  recusada: () => ["Não deu para enviar sua camiseta", "Veja o motivo em Camiseta."],
};
/** Uma etapa de cada vez: pular deixaria a pessoa sem aviso. Recusar vale até a entrega, e a pessoa lê o motivo. */
export const mudarCamiseta = (equipe, id, { estado, motivo = "" }, ip) => sequelize.transaction(async (transaction) => {
  const c = await Camiseta.findByPk(id, { lock: true, transaction });
  if (!c) throw naoExiste("Não encontramos este pedido.");
  const de = c.estado;
  const aberta = ETAPAS_CAMISETA.slice(0, -1).includes(de);
  if (!aberta || (estado !== "recusada" && ETAPAS_CAMISETA.indexOf(estado) !== ETAPAS_CAMISETA.indexOf(de) + 1)) throw naoPermitido("etapa", "Esta não é a próxima etapa do pedido.");
  await c.update({ estado, motivo }, { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "camiseta.etapa", alvo: c.contaId, detalhe: { de, para: estado, ...(motivo && { motivo }) }, ip }, { transaction });
  const [titulo, texto] = NOVA[estado](c);
  await avisar({ conta: c.contaId, tipo: "evento", titulo, texto, chave: `camiseta:${id}:${estado}` }, transaction);
  return { id, ...verCamiseta(c) };
});
