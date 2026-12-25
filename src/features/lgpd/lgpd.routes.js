import { Router } from "express";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { pessoa } from "../suporte/quem.service.js";
import * as c from "./lgpd.controller.js";
import * as s from "./lgpd.schema.js";

export default Router()
  .get("/copia", pessoa, catchAsync(c.copia))
  .get("/pedidos", pessoa, validar(s.listar), catchAsync(c.listar))
  .post("/pedidos", pessoa, idempotencia, validar(s.pedir), catchAsync(c.pedir))
  .delete("/pedidos/:id", pessoa, idempotencia, validar(s.porId), catchAsync(c.retirar));
