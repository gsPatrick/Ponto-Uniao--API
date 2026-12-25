import { contar } from "../../middlewares/limite.js";
import { Auditoria } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { retirar as retirarPedido } from "../suporte/pedidos.service.js";
import { quem } from "../suporte/quem.service.js";
import { copiaAutonomo } from "./copia-autonomo.service.js";
import { copiaEmpresa } from "./copia-empresa.service.js";
import { COPIAS_POR_HORA, NOME_DO_ARQUIVO } from "./lgpd.constants.js";
import * as lgpd from "./lgpd.service.js";

export async function copia(req, res) {
  await contar(`copia:${req.conta.id}`, COPIAS_POR_HORA, 3600, "Você já baixou a cópia há pouco. Tente de novo mais tarde.");
  const dados = req.gestor ? await copiaEmpresa(req.conta, req.gestor) : await copiaAutonomo(req.conta);
  await Auditoria.create({ contaId: req.conta.id, acao: "lgpd.copia", alvo: req.conta.id, ip: req.ip });
  res.set({ "Content-Disposition": `attachment; filename="${NOME_DO_ARQUIVO}"`, "Cache-Control": "private, no-store" }).json({ geradoEm: agora(), ...dados });
}
export const listar = async (req, res) => res.json(await lgpd.listar(quem(req), req.valido.query));
export const pedir = async (req, res) => res.status(201).json(await lgpd.pedir(quem(req), req.valido.body));
export const retirar = async (req, res) => { await retirarPedido(quem(req), req.valido.params.id, "lgpd"); res.status(204).end(); };
