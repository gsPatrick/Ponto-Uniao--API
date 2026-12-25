import { Router } from "express";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { pessoa } from "../suporte/quem.service.js";
import * as c from "./app.controller.js";
import * as s from "./app.schema.js";

export default Router().put("/nota", pessoa, idempotencia, validar(s.avaliar), catchAsync(c.nota));
