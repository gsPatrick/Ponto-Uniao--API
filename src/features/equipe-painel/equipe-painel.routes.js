import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./equipe-painel.controller.js";
import * as s from "./equipe-painel.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];

export default Router()
  .get("/painel", equipe, validar(s.ver), catchAsync(c.ver))
  .get("/filas", equipe, catchAsync(c.verFilas));
