import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { listar } from "../avaliacoes/avaliacoes.schema.js";
import * as c from "./reputacao.controller.js";

const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

export default Router()
  .get("/reputacao", pessoa, catchAsync(c.ver))
  .get("/avaliacoes", pessoa, validar(listar), catchAsync(c.avaliacoes))
  .get("/conquistas", pessoa, catchAsync(c.conquistas));
