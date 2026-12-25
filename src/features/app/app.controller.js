import { avaliar } from "./app.service.js";
export const nota = async (req, res) => res.json(await avaliar(req.conta, req.valido.body));
