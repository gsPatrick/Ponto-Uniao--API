import { porSessao } from "../../utils/cookies.js";
import { resumoDaConta } from "../acesso/acesso.service.js";
import { aceitarConvite, verConvite } from "./convites.service.js";

export const ver = async (req, res) => res.json(await verConvite(req.valido.params.token));
export const aceitar = async (req, res) => {
  const { conta, token } = await aceitarConvite(req.valido.params.token, req.valido.body, { ip: req.ip, userAgent: req.get("user-agent") });
  porSessao(res, conta.tipo, token);
  res.status(201).json(await resumoDaConta(conta));
};
