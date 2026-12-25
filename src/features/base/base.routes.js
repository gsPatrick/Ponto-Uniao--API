import { Router } from "express";
import { autenticar } from "../../middlewares/autenticar.js";
import { autonomo, gestor } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./base.controller.js";
import * as s from "./base.schema.js";

// Sem `contaAtiva`: a conta desativada precisa abrir para mostrar o motivo e o pedido de revisão.
export default Router()
  .get("/autonomo/base", autenticar("autonomo"), autonomo, validar(s.ver), catchAsync(c.autonomo))
  .get("/empresa/base", autenticar("gestor"), gestor, validar(s.ver), catchAsync(c.empresa));
