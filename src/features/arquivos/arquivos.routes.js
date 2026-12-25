import express, { Router } from "express";
import { ARQUIVO_MB } from "../../config/regras.js";
import { autenticar } from "../../middlewares/autenticar.js";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./arquivos.controller.js";
import * as s from "./arquivos.schema.js";

// O corpo só é lido depois de saber quem é: ninguém de fora ocupa a memória.
export default Router()
  .put("/:id/conteudo", autenticar(), limite("arquivo", 60, 900), validar(s.porId), express.raw({ type: () => true, limit: `${ARQUIVO_MB}mb` }), catchAsync(c.enviar))
  .get("/:id/conteudo", autenticar(), validar(s.porId), catchAsync(c.abrir));
