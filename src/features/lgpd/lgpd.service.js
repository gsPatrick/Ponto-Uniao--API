import { PEDIDOS_LGPD } from "../../config/conteudo/ajuda.js";
import { Pedido, sequelize } from "../../models/index.js";
import { emPartes } from "../../utils/paginar.js";
import { abrirPedido, alcance, CONVERSA, verPedido } from "../suporte/pedidos.service.js";

export async function listar(q, { limite, cursor }) {
  const { rows, count } = await Pedido.findAndCountAll({ where: { ...(await alcance(q)), grupo: "lgpd" }, include: CONVERSA, order: [["criadoEm", "DESC"], ["id", "ASC"]], limit: limite, offset: cursor });
  return emPartes(rows.map(verPedido), count, { limite, cursor });
}
export const pedir = async (q, { tipo, texto }) => verPedido(await sequelize.transaction((transaction) =>
  abrirPedido(q, { grupo: "lgpd", tipo, assunto: PEDIDOS_LGPD.find((p) => p.id === tipo).name, texto }, transaction)));
