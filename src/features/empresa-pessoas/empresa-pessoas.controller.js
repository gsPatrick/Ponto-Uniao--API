import { listarPessoas, verPessoa } from "./pessoas.service.js";
import { bloquear, favoritar } from "./relacoes.service.js";

export const listar = async (req, res) => res.json(await listarPessoas(req.gestor, req.valido.query));
export const ver = async (req, res) => res.json(await verPessoa(req.gestor, req.valido.params.id));
export const favorito = (sim) => async (req, res) => res.json(await favoritar(req.gestor, req.valido.params.id, sim));
export const bloqueado = (sim) => async (req, res) => res.json(await bloquear(req.gestor, req.valido.params.id, sim, req.ip));
