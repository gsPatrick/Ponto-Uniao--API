import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./empresa-modelos.controller.js";
import * as s from "./empresa-modelos.schema.js";

const publica = [autenticar("gestor"), contaAtiva, gestor, empresaAtiva, permite("publicar")];

export default Router()
  .get("/", publica, catchAsync(c.listar))
  .post("/", publica, idempotencia, validar(s.guardar), catchAsync(c.guardar))
  .delete("/:id", publica, idempotencia, validar(s.porId), catchAsync(c.apagar));
