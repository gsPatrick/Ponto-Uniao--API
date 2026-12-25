import { listarMarcadas } from "../missoes/lista-autonomo.service.js";
import * as listas from "./autonomo-listas.service.js";

/** tipo: "salva" ou "avise". */
export const listar = (tipo) => async (req, res) => res.json(await listarMarcadas(req, tipo, req.valido.query));
export const marcar = (tipo) => async (req, res) => res.json(await listas.marcar(req.conta.id, req.valido.params.id, tipo));
export const desmarcar = (tipo) => async (req, res) => res.json(await listas.desmarcar(req.conta.id, req.valido.params.id, tipo));
export const verLojas = async (req, res) => { const { lojasEscondidas: itens } = await listas.listasDe(req.conta.id); res.json({ itens, proximo: null, total: itens.length }); };
export const esconder = async (req, res) => res.json(await listas.esconderLoja(req.conta.id, req.valido.params.empresa));
export const mostrar = async (req, res) => res.json(await listas.mostrarLoja(req.conta.id, req.valido.params.empresa));
