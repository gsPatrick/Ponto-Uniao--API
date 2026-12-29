import { pixDaCamiseta } from "./camiseta-valor.service.js";
import * as camiseta from "./camiseta.service.js";

export const ver = async (req, res) => res.json({ camiseta: await camiseta.camisetaDe(req.conta.id), pix: await pixDaCamiseta() });
export const pedir = async (req, res) => res.status(201).json({ camiseta: await camiseta.pedir(req, req.valido.body) });
export const cancelar = async (req, res) => { await camiseta.cancelar(req); res.status(204).end(); };
export const prepararComprovante = async (req, res) => res.status(201).json(await camiseta.prepararComprovante(req));
export const prepararFoto = async (req, res) => res.status(201).json(await camiseta.prepararFoto(req));
export const confirmarFoto = async (req, res) => res.status(201).json({ camiseta: await camiseta.confirmarFoto(req, req.valido.body) });
