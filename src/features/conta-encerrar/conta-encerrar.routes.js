import { Router } from "express";
import { autenticar } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { proibido } from "../../utils/app-error.js";
import { pessoa } from "../suporte/quem.service.js";
import * as c from "./conta-encerrar.controller.js";
import * as s from "./conta-encerrar.schema.js";

// Excluir vale até para quem parou no meio do cadastro ou está com a conta desativada. Acesso da equipe quem tira é a administração.
const dona = [autenticar(), (req, res, next) => next(req.conta.tipo === "equipe" ? proibido() : undefined)];

export default Router()
  .get("/excluir", dona, catchAsync(c.prever))
  .post("/excluir", dona, idempotencia, validar(s.excluir), catchAsync(c.excluir))
  .get("/revisao", pessoa, catchAsync(c.situacao))
  .post("/revisao", pessoa, idempotencia, validar(s.revisao), catchAsync(c.revisao));
