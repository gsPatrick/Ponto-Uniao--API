import * as s from "./suspensao.service.js";

export const ver = async (req, res) => res.json(await s.verSuspensao(req));
export const justificar = async (req, res) => res.json(await s.justificar(req, req.valido.body));
export const retirar = async (req, res) => res.json(await s.retirarJustificativa(req));
