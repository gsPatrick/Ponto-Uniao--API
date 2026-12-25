import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./autonomo-perfil.controller.js";
import * as s from "./autonomo-perfil.schema.js";

const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

export default Router()
  .get("/perfil", pessoa, catchAsync(c.ver))
  .patch("/perfil", pessoa, idempotencia, validar(s.perfil), catchAsync(c.salvar))
  .get("/perfil-publico", pessoa, catchAsync(c.publico))
  .get("/agenda", pessoa, catchAsync(c.agenda))
  .put("/agenda", pessoa, idempotencia, validar(s.agenda), catchAsync(c.mudarAgenda));
