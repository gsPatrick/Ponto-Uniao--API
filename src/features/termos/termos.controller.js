import { enviarPdf } from "../../utils/papel-pdf.js";
import { quem } from "../suporte/quem.service.js";
import { aceitePdf } from "./aceite-pdf.service.js";
import * as termos from "./termos.service.js";

export const ver = async (req, res) => res.json(await termos.verTermos(quem(req)));
export const aceitar = async (req, res) => res.json(await termos.aceitar(quem(req)));
export const aceito = async (req, res) => res.json(await termos.textoAceito(quem(req), req.valido.params.id));
export async function aceitoPdf(req, res) {
  const { nome, conteudo } = await aceitePdf(quem(req), req.valido.params.id, req.valido.query.texto);
  enviarPdf(res, nome, conteudo);
}
