import { tirarSessao } from "../../utils/cookies.js";
import { quem } from "../suporte/quem.service.js";
import { excluirConta, preverExclusao } from "./excluir.service.js";
import { pedirRevisao, verSituacao } from "./revisao.service.js";

export const prever = async (req, res) => res.json(await preverExclusao(req.conta));
export const excluir = async (req, res) => {
  const inativada = await excluirConta(req.conta, req.valido.body.senha);
  tirarSessao(res, req.conta.tipo);
  if (inativada) return res.json(inativada);
  res.status(204).end();
};
export const situacao = async (req, res) => res.json(await verSituacao(quem(req)));
export const revisao = async (req, res) => res.status(201).json(await pedirRevisao(quem(req), req.valido.body.texto));
