import * as camiseta from "./camiseta.service.js";

export const ver = async (req, res) => res.json({ camiseta: await camiseta.camisetaDe(req.conta.id) });
export const pedir = async (req, res) => res.status(201).json({ camiseta: await camiseta.pedir(req, req.valido.body) });
export const cancelar = async (req, res) => { await camiseta.cancelar(req); res.status(204).end(); };
