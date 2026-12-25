import { Router } from "express";
import { autenticar } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./seguro.controller.js";
import * as s from "./seguro.schema.js";

// Sem `contaAtiva`: quem se machucou na missão registra mesmo que a conta tenha sido desativada depois.
const pessoa = [autenticar("autonomo"), autonomo];

export default Router()
  .get("/", pessoa, catchAsync(c.ver))
  .post("/pedidos", pessoa, idempotencia, validar(s.registrar), catchAsync(c.registrar))
  .delete("/pedidos/:id", pessoa, idempotencia, validar(s.porId), catchAsync(c.retirar));
