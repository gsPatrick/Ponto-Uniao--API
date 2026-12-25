import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./equipe.controller.js";
import * as s from "./equipe.schema.js";

// Outras features dividem /v1/equipe: a proteção vai em cada rota, nunca no router inteiro.
const equipe = [autenticar("equipe"), contaAtiva];

export default Router()
  .get("/cadastros", equipe, validar(s.listar), catchAsync(c.listar))
  .get("/cadastros/:id", equipe, validar(s.porConta), catchAsync(c.abrir))
  .post("/cadastros/:id/decisao", equipe, idempotencia, validar(s.decidir), catchAsync(c.decidir));
