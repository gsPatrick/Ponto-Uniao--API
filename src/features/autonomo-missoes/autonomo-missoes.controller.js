import { listarVagas } from "../missoes/lista-autonomo.service.js";
import { verDetalhe } from "./detalhe.service.js";
import { verHistorico } from "./historico.service.js";

export const listar = async (req, res) => res.json(await listarVagas(req, req.valido.query));
export const historico = async (req, res) => res.json(await verHistorico(req, req.valido.query));
export const detalhe = async (req, res) => res.json(await verDetalhe(req, req.valido.params.id));
