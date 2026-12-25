import * as s from "./emails-painel.service.js";

export const listar = async (req, res) => res.json(s.listar());
export const previa = async (req, res) => res.json(await s.previa(req.valido.params.modelo, req.valido.body));
export const testar = async (req, res) => res.json(await s.testar(req.conta, req.valido.params.modelo, req.valido.body, req.ip));
