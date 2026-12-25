import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { feitoEm } from "../../middlewares/feito-em.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./suspensao.controller.js";
import * as s from "./suspensao.schema.js";

const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

export default Router()
  .get("/", pessoa, catchAsync(c.ver))
  .put("/justificativa", pessoa, idempotencia, feitoEm, validar(s.justificar), catchAsync(c.justificar))
  .delete("/justificativa", pessoa, idempotencia, feitoEm, catchAsync(c.retirar));
