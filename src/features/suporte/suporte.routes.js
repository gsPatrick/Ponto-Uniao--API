import { Router } from "express";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { pessoa } from "./quem.service.js";
import * as c from "./suporte.controller.js";
import * as s from "./suporte.schema.js";

export default Router()
  .get("/pedidos", pessoa, validar(s.listar), catchAsync(c.listar))
  .post("/pedidos", pessoa, idempotencia, validar(s.criar), catchAsync(c.criar))
  .post("/pedidos/:id/mensagens", pessoa, idempotencia, validar(s.responder), catchAsync(c.responder))
  .patch("/pedidos/:id", pessoa, idempotencia, validar(s.mudar), catchAsync(c.mudar))
  .delete("/pedidos/:id", pessoa, idempotencia, validar(s.porId), catchAsync(c.apagar))
  .post("/anexos", pessoa, validar(s.prepararAnexo), catchAsync(c.prepararAnexo))
  .get("/anexos/:id", pessoa, validar(s.abrirAnexo), catchAsync(c.abrirAnexo))
  .delete("/anexos/:id", pessoa, validar(s.porId), catchAsync(c.tirarAnexo));
