import { Router } from "express";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { pessoa } from "../suporte/quem.service.js";
import * as c from "./documentos.controller.js";
import * as s from "./documentos.schema.js";

export default Router()
  .get("/", pessoa, catchAsync(c.listar))
  .get("/:id/arquivo", pessoa, validar(s.abrir), catchAsync(c.abrir))
  .post("/:id", pessoa, idempotencia, validar(s.porDocumento), catchAsync(c.preparar))
  .post("/:id/confirmar", pessoa, idempotencia, validar(s.confirmar), catchAsync(c.confirmar));
