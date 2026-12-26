import * as turmas from "../turmas/turmas-equipe.service.js";
import { turmasPorMarcar } from "./turmas-por-marcar.service.js";
import { marcarTurma } from "../turmas/turmas-marcar.service.js";
import { comPrazo } from "../equipe-painel/prazo-da-fila.service.js";

const acao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.id, req.valido.body, req.ip));
export const listar = async (req, res) => res.json(await comPrazo(["turmas"], await (req.valido.query.situacao === "marcar" ? turmasPorMarcar : turmas.listarTurmas)(req.valido.query)));
export const ver = async (req, res) => res.json(await turmas.verTurma(req.valido.params.id));
export const criar = async (req, res) => res.status(201).json(await turmas.criarTurma(req.conta, req.valido.body, req.ip));
export const editar = acao(turmas.editarTurma);
export const cancelar = acao(turmas.cancelarTurma);
export const marcar = acao(marcarTurma);
