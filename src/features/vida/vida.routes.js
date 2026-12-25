import { Router } from "express";
import { VIDA_LIGADA } from "../../config/regras.js";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./vida.controller.js";
import * as s from "./vida.schema.js";

// Montado em /v1: a proteção fica em cada rota, senão bloquearia as outras features.
const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

const rotas = Router();
// Desligada (config/regras.js), a rota não existe para ninguém. O que a pessoa guardou continua no banco.
if (VIDA_LIGADA) rotas
  .get("/vida/hoje", pessoa, catchAsync(c.hoje))
  .patch("/autonomo/vida", pessoa, idempotencia, validar(s.salvar), catchAsync(c.salvar));
export default rotas;
