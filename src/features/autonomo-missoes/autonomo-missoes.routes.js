import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./autonomo-missoes.controller.js";
import * as s from "./autonomo-missoes.schema.js";

const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

export default Router()
  .get("/", pessoa, validar(s.listar), catchAsync(c.listar))
  .get("/historico", pessoa, validar(s.historico), catchAsync(c.historico))
  .get("/:id", pessoa, validar(s.porId), catchAsync(c.detalhe));
