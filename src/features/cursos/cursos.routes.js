import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { feitoEm } from "../../middlewares/feito-em.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./cursos.controller.js";
import * as s from "./cursos.schema.js";

export default Router()
  .get("/", autenticar(), contaAtiva, catchAsync(c.listar))
  .post("/:id/concluir", autenticar("autonomo"), contaAtiva, autonomo, idempotencia, feitoEm, validar(s.porCurso), catchAsync(c.concluir));
