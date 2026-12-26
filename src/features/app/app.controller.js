import { avaliar } from "./app.service.js";
import * as usos from "./uso.service.js";
export const nota = async (req, res) => res.json(await avaliar(req.conta, req.valido.body));

export const uso = async (req, res) => { await usos.contarUso(req.conta, req.sessao, req.valido.body); res.status(204).end(); };
export const verUso = async (req, res) => res.json(await usos.verUso(req.valido.query));
