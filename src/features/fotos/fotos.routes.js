import express, { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { limite } from "../../middlewares/limite.js";
import { autonomo, empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { AppError } from "../../utils/app-error.js";
import { catchAsync } from "../../utils/catch-async.js";
import { resumo } from "../../utils/cripto.js";
import { FOTO_MB } from "./fotos.constants.js";
import * as c from "./fotos.controller.js";
import * as s from "./fotos.schema.js";

const ler = express.raw({ type: () => true, limit: `${FOTO_MB}mb` });
/** A imagem só é lida depois de saber quem é. Para a chave de repetição fica o resumo dela, não 20 MB. */
const receber = (req, res, next) => ler(req, res, (e) => {
  if (e) return next(e.type === "entity.too.large" ? new AppError(413, "grande-demais", `A foto passa de ${FOTO_MB} MB. Escolha uma menor.`) : e);
  req.imagem = req.body;
  req.body = { imagem: Buffer.isBuffer(req.imagem) ? resumo(req.imagem) : "" };
  next();
});
const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];
const loja = [autenticar("gestor"), contaAtiva, gestor, empresaAtiva];
const equipe = [autenticar("equipe"), contaAtiva];
const envio = [limite("foto", 40, 900), receber, idempotencia, validar(s.trocar), catchAsync(c.trocar)];
const ajuste = [idempotencia, validar(s.ajustar), catchAsync(c.ajustar)];

export default Router()
  .put("/conta/foto", pessoa, envio)
  .patch("/conta/foto", pessoa, ajuste)
  .delete("/conta/foto", pessoa, idempotencia, catchAsync(c.remover))
  .put("/empresa/foto", loja, permite("conta"), envio)
  .patch("/empresa/foto", loja, permite("conta"), ajuste)
  .delete("/empresa/foto", loja, permite("conta"), idempotencia, catchAsync(c.remover))
  .get("/fotos/autonomo/:id/:tamanho", pessoa, validar(s.abrir), catchAsync(c.abrir))
  .get("/fotos/empresa/:id/:tamanho", loja, validar(s.abrir), catchAsync(c.abrir))
  .get("/fotos/convite/:token/:tamanho", limite("foto-convite", 60, 900), validar(s.doConvite), catchAsync(c.abrirDoConvite));
/** Quem usa o painel: o e-mail, o nome e a própria foto. Só a equipe vê. */
export const equipeEu = Router()
  .get("/eu", equipe, catchAsync(c.euDaEquipe))
  .put("/eu/foto", equipe, envio)
  .patch("/eu/foto", equipe, ajuste)
  .delete("/eu/foto", equipe, idempotencia, catchAsync(c.remover))
  .get("/eu/foto/:id", equipe, validar(s.porId), catchAsync(c.abrirMinha));
