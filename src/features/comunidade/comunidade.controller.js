import * as comunidade from "./comunidade.service.js";
import { muralDe } from "./mural.service.js";

export const listar = async (req, res) => res.json(await comunidade.listar(req, req.valido.query));
export const mural = async (req, res) => res.json(await muralDe(req.conta.id));
export const reagir = async (req, res) => res.json(await comunidade.reagir(req, req.valido.params.id, req.valido.body.reacao));
export const sugerir = async (req, res) => res.status(201).json(await comunidade.sugerir(req, req.valido.body.texto));
export const retirar = async (req, res) => { await comunidade.retirar(req, req.valido.params.id); res.status(204).end(); };
