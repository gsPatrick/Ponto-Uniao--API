import { contestar, retirar } from "./contestar-nota.service.js";

export const criar = async (req, res) => res.status(201).json(await contestar(req, req.valido.params.id, req.valido.body));
export const apagar = async (req, res) => { await retirar(req, req.valido.params.id); res.status(204).end(); };
