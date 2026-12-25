import { abrir as entrar } from "./eventos.service.js";

export const abrir = async (req, res) => entrar(req.conta, req.sessao, res, { voltou: !!req.get("last-event-id") });
