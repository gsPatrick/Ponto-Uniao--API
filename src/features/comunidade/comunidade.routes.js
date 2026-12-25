import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { modulo } from "../../middlewares/modulo.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./comunidade.controller.js";
import * as s from "./comunidade.schema.js";

const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];
const ligada = modulo("COMUNIDADE_LIGADA");

export default Router()
  .get("/dicas", pessoa, validar(s.listar), catchAsync(c.listar))
  .get("/mural", pessoa, catchAsync(c.mural))
  .put("/dicas/:id/reacao", pessoa, idempotencia, ligada, validar(s.reagir), catchAsync(c.reagir))
  .post("/dicas", pessoa, idempotencia, ligada, validar(s.sugerir), catchAsync(c.sugerir))
  .delete("/dicas/:id", pessoa, idempotencia, validar(s.porId), catchAsync(c.retirar));
