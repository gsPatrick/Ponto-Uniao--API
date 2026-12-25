import { concluirCurso, listarCursos } from "./cursos.service.js";

export const listar = async (req, res) => res.json(await listarCursos(req.conta));
export const concluir = async (req, res) => res.json(await concluirCurso(req.conta, req.valido.params.id, req.feito));
