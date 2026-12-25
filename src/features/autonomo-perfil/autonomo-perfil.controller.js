import { salvarAgenda, verAgenda } from "./agenda.service.js";
import { perfilBase } from "./perfil-base.service.js";
import { perfilPublico, salvarPerfil } from "./perfil.service.js";

export const ver = async (req, res) => res.json(await perfilBase(req.autonomo, req.conta));
export const salvar = async (req, res) => res.json(await salvarPerfil(req.autonomo, req.conta, req.valido.body));
export const publico = async (req, res) => res.json(await perfilPublico(req.autonomo, req.conta));
export const agenda = async (req, res) => res.json(await verAgenda(req.conta));
export const mudarAgenda = async (req, res) => res.json(await salvarAgenda(req.conta, req.valido.body));
