import { apagarModelo, guardarModelo, listarModelos } from "./modelos.service.js";

export const listar = async (req, res) => res.json(await listarModelos(req.gestor));
export const guardar = async (req, res) => res.status(201).json(await guardarModelo(req.gestor, req.valido.body));
export const apagar = async (req, res) => { await apagarModelo(req.gestor, req.valido.params.id); res.status(204).end(); };
