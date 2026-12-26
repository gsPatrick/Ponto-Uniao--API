import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./equipe-painel.controller.js";
import * as s from "./equipe-painel.schema.js";
import { abrirDaEquipe } from "../fotos/fotos.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];

export default Router()
  .get("/painel", equipe, validar(s.ver), catchAsync(c.ver))
  .get("/agenda", equipe, catchAsync(c.verAgenda))
  .get("/fotos/:id/:tamanho", equipe, validar(abrirDaEquipe), catchAsync(c.verFoto))
  .get("/motivos", equipe, catchAsync(c.verMotivos))
  .get("/recusas", equipe, catchAsync(c.verRecusas))
  .get("/auditoria", equipe, validar(s.registro), catchAsync(c.verRegistro))
  .get("/auditoria/quem", equipe, catchAsync(c.verQuemFez))
  .get("/filas", equipe, catchAsync(c.verFilas));
