import { quem } from "../suporte/quem.service.js";
import * as termos from "./termos.service.js";

export const ver = async (req, res) => res.json(await termos.verTermos(quem(req)));
export const aceitar = async (req, res) => res.json(await termos.aceitar(quem(req)));
export const aceito = async (req, res) => res.json(await termos.textoAceito(quem(req), req.valido.params.id));
