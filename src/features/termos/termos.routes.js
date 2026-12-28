import { Router } from "express";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { pessoa } from "../suporte/quem.service.js";
import * as c from "./termos.controller.js";
import * as s from "./termos.schema.js";

export default Router()
  .get("/", pessoa, catchAsync(c.ver))
  .get("/aceites/:id.pdf", pessoa, validar(s.aceitoPdf), catchAsync(c.aceitoPdf))
  .get("/aceites/:id", pessoa, validar(s.porId), catchAsync(c.aceito))
  .post("/aceite", pessoa, idempotencia, validar(s.aceitar), catchAsync(c.aceitar));
