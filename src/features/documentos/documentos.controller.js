import { quem } from "../suporte/quem.service.js";
import * as envio from "./documentos-enviar.service.js";
import { listar as listarPapeis } from "./documentos-papeis.service.js";

export const listar = async (req, res) => res.json(await listarPapeis(quem(req)));
export const preparar = async (req, res) => res.status(201).json(await envio.preparar(quem(req), req.valido.params.id, req.valido.body.trocar));
export const confirmar = async (req, res) => res.json(await envio.confirmar(quem(req), req.valido.params.id, req.valido.body.arquivo, req.valido.body.trocar));
export const abrir = async (req, res) => {
  const { mime, conteudo } = await envio.abrir(quem(req), req.valido.params.id, req.valido.query.parte);
  res.set({ "Content-Type": mime, "Content-Disposition": "inline", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'" }).send(conteudo);
};
