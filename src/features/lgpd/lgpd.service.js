import { Pedido, sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { emPartes } from "../../utils/paginar.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { abrirPedido, alcance, CONVERSA, verPedido } from "../suporte/pedidos.service.js";

export async function listar(q, { limite, cursor }) {
  const { rows, count } = await Pedido.findAndCountAll({ where: { ...(await alcance(q)), grupo: "lgpd" }, include: CONVERSA, order: [["criadoEm", "DESC"], ["id", "ASC"]], limit: limite, offset: cursor });
  return emPartes(rows.map(verPedido), count, { limite, cursor });
}
export const pedir = async (q, { tipo, texto }) => verPedido(await sequelize.transaction(async (transaction) => {
  const { id, nome } = await escolher("lgpd", "pedidos", tipo, { campo: "tipo", erro: "Escolha o que você quer." }, transaction);
  await conferirLimite("pedidoDosDados", texto, "texto", transaction);
  const { prazoDosDados } = (await conteudoAgora("limites", transaction)).valor;
  return abrirPedido(q, { grupo: "lgpd", tipo: id, assunto: nome, texto, prazo: somarDias(diaEm(agora()), prazoDosDados) }, transaction);
}));
