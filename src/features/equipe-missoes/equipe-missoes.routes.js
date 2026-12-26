import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./equipe-missoes.controller.js";
import * as s from "./equipe-missoes.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];

export default Router()
  .get("/missoes", equipe, validar(s.todas), catchAsync(c.todas))
  .get("/missoes/horas", equipe, validar(s.listar), catchAsync(c.listar("horas")))
  .get("/missoes/negadas", equipe, validar(s.listar), catchAsync(c.listar("negadas")))
  .get("/missoes/suspensoes", equipe, validar(s.listar), catchAsync(c.listar("suspensoes")))
  .get("/missoes/decididos", equipe, validar(s.decididos), catchAsync(c.decididos))
  .get("/missoes/faltas", equipe, validar(s.faltas), catchAsync(c.faltas))
  .get("/missoes/faltas/:id", equipe, validar(s.porId), catchAsync(c.falta))
  .get("/missoes/casos/:id", equipe, validar(s.porId), catchAsync(c.ver))
  .get("/missoes/:id", equipe, validar(s.porId), catchAsync(c.missao))
  .post("/missoes/horas/:id/decisao", equipe, idempotencia, validar(s.horas), catchAsync(c.horas))
  .post("/missoes/negadas/:id/decisao", equipe, idempotencia, validar(s.negada), catchAsync(c.negada))
  .post("/missoes/suspensoes/:id/decisao", equipe, idempotencia, validar(s.justificativa), catchAsync(c.justificativa))
  .post("/missoes/faltas/:id/desfazer", equipe, idempotencia, validar(s.desfazerFalta), catchAsync(c.desfazerFalta))
  .get("/pessoas/:id/reservas", equipe, validar(s.porId), catchAsync(c.reservas))
  .post("/pessoas/:id/reservas/cancelar", equipe, idempotencia, validar(s.cancelarReservas), catchAsync(c.cancelarReservas));
