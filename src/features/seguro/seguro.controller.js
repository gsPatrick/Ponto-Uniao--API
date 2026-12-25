import { retirar as retirarPedido } from "../suporte/pedidos.service.js";
import { quem } from "../suporte/quem.service.js";
import * as seguro from "./seguro.service.js";

export const ver = async (req, res) => res.json(await seguro.ver(quem(req)));
export const registrar = async (req, res) => res.status(201).json(await seguro.registrar(quem(req), req.valido.body));
export const retirar = async (req, res) => { await retirarPedido(quem(req), req.valido.params.id, "seguro"); res.status(204).end(); };
