import * as vida from "./vida.service.js";

export const hoje = async (req, res) => res.json(await vida.hoje(req));
export const salvar = async (req, res) => res.json(await vida.salvar(req, req.valido.body));
