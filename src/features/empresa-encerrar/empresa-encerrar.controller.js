import { Empresa } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { tirarSessao } from "../../utils/cookies.js";
import * as s from "./encerrar.service.js";

/** Encerrou na hora: a sessão de quem pediu já não vale. */
export const pedir = async (req, res) => {
  const r = await s.pedirComoDono(req, req.valido.body.senha, req.ip);
  if (r.situacao === "encerrada") tirarSessao(res, req.conta.tipo);
  res.json(r);
};
export const ver = async (req, res) => res.json(await s.verEncerramento(req.empresa));
export const desistir = async (req, res) => res.json(await s.desistir(req.empresa.id, req.conta.id, req.ip));
export const equipeVer = async (req, res) => {
  const e = await Empresa.findByPk(req.valido.params.id);
  if (!e) throw naoExiste("Não encontramos esta empresa.");
  res.json(await s.verEncerramento(e));
};
export const equipePedir = async (req, res) => res.json(await s.pedirComoEquipe(req.conta, req.valido.params.id, req.valido.body, req.ip));
export const equipeDesistir = async (req, res) => res.json(await s.desistir(req.valido.params.id, req.conta.id, req.ip));
export const equipeConcluir = async (req, res) => res.json(await s.concluirComoEquipe(req.conta, req.valido.params.id, req.ip));
export const devolucao = async (req, res) => res.json(await s.registrarDevolucao(req.conta, req.valido.params.id, req.valido.body, req.ip));
