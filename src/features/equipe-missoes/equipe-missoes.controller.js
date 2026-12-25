import * as decidir from "./decidir.service.js";
import { listarFila, verCaso } from "./fila.service.js";
import { listarMissoes, verMissao } from "./lista.service.js";

export const listar = (fila) => async (req, res) => res.json(await listarFila(fila, req.valido.query));
export const todas = async (req, res) => res.json(await listarMissoes(req.valido.query));
export const missao = async (req, res) => res.json(await verMissao(req.conta, req.valido.params.id, req.ip));
export const ver = async (req, res) => res.json(await verCaso(req.conta, req.valido.params.id, req.ip));
const decisao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.id, req.valido.body, req.ip));
export const horas = decisao(decidir.decidirHoras);
export const negada = decisao(decidir.decidirNegada);
export const justificativa = decisao(decidir.decidirJustificativa);
