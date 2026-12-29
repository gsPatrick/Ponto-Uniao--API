/** A parte de apoio de `settings`, com os nomes do front (mapa, 4.9 e 4.10). */
import { NotaApp, Pedido } from "../../models/index.js";
import { camisetaDe } from "../camiseta/camiseta.service.js";
import { pixDaCamiseta } from "../camiseta/camiseta-valor.service.js";
import { carteiraDe } from "../cursos/carteira.service.js";
import { muralDe } from "../comunidade/mural.service.js";
import { situacaoDosDocumentos } from "../documentos/documentos.service.js";
import { aceitesDe, termosDeAgora } from "../termos/termos.service.js";
import { vidaDe } from "../vida/vida.service.js";
import { alcance, CONVERSA, verPedido } from "./pedidos.service.js";
import { Empresa, Gestor } from "../../models/index.js";
import { responde } from "./quem.service.js";
import { NA_BASE } from "./suporte.constants.js";

/** Aceita a conta sozinha, ou com o gestor que o middleware já leu, para não ler de novo. */
export async function apoioBase(conta, { gestor } = {}) {
  const g = gestor ?? (conta.tipo === "gestor" ? await Gestor.findOne({ where: { contaId: conta.id, removidoEm: null }, include: { model: Empresa, as: "empresa" } }) : null);
  const q = { conta, gestor: g };
  const dono = responde(q);
  const [linhas, docs, aceites, nota, camiseta, mural, carteira, camisetaPix] = await Promise.all([
    alcance(q).then((where) => Pedido.findAll({ where, include: CONVERSA, order: [["criadoEm", "DESC"], ["id", "ASC"]], limit: NA_BASE })),
    dono ? situacaoDosDocumentos(q) : { documentos: {}, enviados: [], trocados: {}, recusados: {}, docPedido: null }, aceitesDe(conta.id), NotaApp.findByPk(conta.id),
    g ? null : camisetaDe(conta.id), g ? null : muralDe(conta.id), g ? null : carteiraDe(conta.id), g ? null : pixDaCamiseta(),
  ]);
  const parte = (grupos) => linhas.filter((p) => grupos.includes(p.grupo)).map(verPedido);
  const parada = conta.situacao === "desativada" ? conta : g?.empresa ?? conta;
  return {
    chamados: parte(["suporte", "conta"]), pedidos: parte(["lgpd", "seguro"]), ...docs,
    aceite: aceites[0]?.versao ?? "", aceites, termos: termosDeAgora(g ? "empresa" : "autonomo", aceites[0]?.versao), nota: nota?.nota ?? 0, notaTexto: nota?.texto ?? "", conta: parada.situacao, contaMotivo: parada.motivo,
    ...(!g && { camiseta, camisetaPix, mural, carteira, vida: vidaDe(conta) }),
  };
}
