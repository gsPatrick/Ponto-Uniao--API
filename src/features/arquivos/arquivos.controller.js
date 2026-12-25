import express from "express";
import { AppError } from "../../utils/app-error.js";
import * as arquivos from "./arquivos.service.js";
import { maximoMb } from "./arquivos.constants.js";

/** O tamanho depende do que é: anexo do suporte ou documento. O corpo só é lido depois de achar o lugar dele. */
export const lerCorpo = async (req, res, next) => {
  const mb = maximoMb((await arquivos.esperado(req.conta, req.valido.params.id)).papel);
  express.raw({ type: () => true, limit: `${mb}mb` })(req, res, (e) => next(e?.type === "entity.too.large" ? new AppError(413, "grande-demais", `O arquivo passa de ${mb} MB. Escolha um menor.`) : e));
};
export const enviar = async (req, res) => res.json(await arquivos.receber(req.conta, req.valido.params.id, req.body));
export const abrir = async (req, res) => {
  const { mime, conteudo } = await arquivos.abrir(req.conta, req.valido.params.id, req.ip);
  res.set({ "Content-Type": mime, "Content-Disposition": "inline", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'" }).send(conteudo);
};
