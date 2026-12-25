import { conferirLimite } from "../conteudo/listas.service.js";
import { ASSUNTOS } from "../../config/conteudo/ajuda.js";
import { Pedido, sequelize } from "../../models/index.js";
import { invalido } from "../../utils/app-error.js";
import { emPartes } from "../../utils/paginar.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { prenderAnexos } from "./anexos.service.js";
import { abrirPedido, alcance, CONVERSA, reler, verPedido } from "./pedidos.service.js";
import { DO_SUPORTE } from "./suporte.constants.js";

const SITUACAO = { abertos: ["enviado", "atendimento", "respondido"], encerrados: ["encerrado"] };
/** Abertos primeiro, e o de conversa mais nova no alto, como a tela mostra. */
export async function listar(q, { situacao, limite, cursor }) {
  const where = { ...(await alcance(q)), grupo: DO_SUPORTE, ...(situacao !== "todos" && { situacao: SITUACAO[situacao] }) };
  const { rows, count } = await Pedido.findAndCountAll({ where, include: CONVERSA, order: [[sequelize.literal("situacao = 'encerrado'"), "ASC"], ["atualizadoEm", "DESC"], ["id", "ASC"]], limit: limite, offset: cursor });
  return emPartes(rows.map(verPedido), count, { limite, cursor });
}
export async function criar(q, { tipo, assunto, texto, onde, anexos }) {
  await conferirLimite("mensagemDoSuporte", texto, "texto");
  const { assuntos } = await conteudoAtual();
  // O aplicativo aberto sem internet ainda mostra a lista do código: ela continua valendo.
  if (![...assuntos[q.area][tipo], ...ASSUNTOS[q.area][tipo]].includes(assunto)) throw invalido("dado-invalido", "Escolha um assunto da lista.", { campo: "assunto" });
  const p = await sequelize.transaction(async (transaction) => {
    const novo = await abrirPedido(q, { grupo: "suporte", tipo, assunto, texto, onde }, transaction);
    await prenderAnexos(q.conta.id, anexos, { pedidoId: novo.id }, transaction);
    return novo;
  });
  return reler(p.id);
}
