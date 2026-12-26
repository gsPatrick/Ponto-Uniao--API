/** Turmas presenciais no painel. As contas e os formatos são de features/turmas. */
import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as s from "../turmas/turmas.schema.js";
import { listarTurmas } from "./equipe-turmas.schema.js";
import * as c from "./equipe-turmas.controller.js";

const equipe = [autenticar("equipe"), contaAtiva], grava = [...equipe, idempotencia];

export default Router()
  .get("/turmas", equipe, validar(listarTurmas), catchAsync(c.listar))
  .post("/turmas", grava, validar(s.criarTurma), catchAsync(c.criar))
  .get("/turmas/enderecos", equipe, catchAsync(c.enderecos))
  .get("/turmas/:id", equipe, validar(s.porTurma), catchAsync(c.ver))
  .put("/turmas/:id", grava, validar(s.editarTurma), catchAsync(c.editar))
  .post("/turmas/:id/cancelar", grava, validar(s.cancelarTurma), catchAsync(c.cancelar))
  .post("/turmas/:id/marcas", grava, validar(s.marcarTurma), catchAsync(c.marcar));
