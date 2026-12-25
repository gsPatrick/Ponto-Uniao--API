import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./vida.controller.js";
import * as s from "./vida.schema.js";

// Montado em /v1: a proteção fica em cada rota, senão bloquearia as outras features.
const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

export default Router()
  .get("/vida/hoje", pessoa, catchAsync(c.hoje))
  .patch("/autonomo/vida", pessoa, idempotencia, validar(s.salvar), catchAsync(c.salvar));
