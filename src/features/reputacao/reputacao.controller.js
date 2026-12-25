import { listarAvaliacoes } from "../avaliacoes/avaliacoes-listar.service.js";
import { listarConquistas } from "./conquistas.service.js";
import { verReputacao } from "./reputacao.service.js";

export const ver = async (req, res) => res.json(await verReputacao(req.conta.id));
export const avaliacoes = async (req, res) => res.json(await listarAvaliacoes({ contaId: req.conta.id }, req.valido.query, { doDono: true }));
export const conquistas = async (req, res) => res.json(await listarConquistas(req.autonomo));
