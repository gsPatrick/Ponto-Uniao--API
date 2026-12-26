import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { pessoa } from "../suporte/quem.service.js";
import * as c from "./app.controller.js";
import * as s from "./app.schema.js";

export default Router().put("/nota", pessoa, idempotencia, validar(s.avaliar), catchAsync(c.nota)).post("/uso", autenticar(), validar(s.uso), catchAsync(c.uso));
/** Montada em /v1/equipe. */
export const equipeUso = Router().get("/uso", autenticar("equipe"), contaAtiva, validar(s.verUso), catchAsync(c.verUso));
