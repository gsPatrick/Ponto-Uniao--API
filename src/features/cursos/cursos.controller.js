import { concluirCurso, listarCursos } from "./cursos.service.js";
import { carteiraDe, confirmarCarteira, prepararCarteira } from "./carteira.service.js";
import * as turmas from "../turmas/turmas-inscrever.service.js";

export const listar = async (req, res) => {
  const [cursos, carteira] = await Promise.all([listarCursos(req.conta), req.conta.tipo === "autonomo" ? carteiraDe(req.conta.id) : null]);
  res.json({ ...cursos, carteira });
};
export const concluir = async (req, res) => res.json(await concluirCurso(req.conta, req.valido.params.id, req.feito));
export const carteira = async (req, res) => res.json({ carteira: await carteiraDe(req.conta.id) });
export const prepararEnvioDaCarteira = async (req, res) => res.status(201).json(await prepararCarteira(req.conta));
export const enviarCarteira = async (req, res) => res.json(await confirmarCarteira(req.conta, req.valido.body));
export const inscrever = async (req, res) => res.json({ turma: await turmas.inscrever(req.conta, req.valido.params.id) });
export const desistir = async (req, res) => res.json({ turma: await turmas.desistir(req.conta, req.valido.params.id) });
