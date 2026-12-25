import * as pedidos from "./pedidos.service.js";
import { quem } from "./quem.service.js";
import * as suporte from "./suporte.service.js";

export const listar = async (req, res) => res.json(await suporte.listar(quem(req), req.valido.query));
export const criar = async (req, res) => res.status(201).json(await suporte.criar(quem(req), req.valido.body));
export const responder = async (req, res) => res.status(201).json(await pedidos.responder(quem(req), req.valido.params.id, req.valido.body.texto));
export const mudar = async (req, res) => res.json(await pedidos.mudarSituacao(quem(req), req.valido.params.id, req.valido.body.situacao));
export const apagar = async (req, res) => { await pedidos.apagar(quem(req), req.valido.params.id); res.status(204).end(); };
