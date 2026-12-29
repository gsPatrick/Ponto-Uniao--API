import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { modulo } from "../../middlewares/modulo.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./camiseta.controller.js";
import * as s from "./camiseta.schema.js";

const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

export default Router()
  .get("/", pessoa, catchAsync(c.ver))
  .post("/", pessoa, idempotencia, modulo("CAMISETA_LIGADA"), validar(s.pedir), catchAsync(c.pedir))
  .post("/comprovante", pessoa, modulo("CAMISETA_LIGADA"), catchAsync(c.prepararComprovante))
  .post("/foto", pessoa, modulo("CAMISETA_LIGADA"), catchAsync(c.prepararFoto))
  .post("/foto/confirmar", pessoa, idempotencia, modulo("CAMISETA_LIGADA"), validar(s.confirmarFoto), catchAsync(c.confirmarFoto))
  .delete("/", pessoa, idempotencia, catchAsync(c.cancelar));
