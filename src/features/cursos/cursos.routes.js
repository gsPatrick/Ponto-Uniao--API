import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { feitoEm } from "../../middlewares/feito-em.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { modulo } from "../../middlewares/modulo.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./cursos.controller.js";
import * as s from "./cursos.schema.js";
import { porTurma } from "../turmas/turmas.schema.js";

const eu = [autenticar("autonomo"), contaAtiva, autonomo];
export default Router()
  .get("/", autenticar(), contaAtiva, catchAsync(c.listar))
  .get("/carteira", eu, catchAsync(c.carteira))
  .post("/carteira", eu, idempotencia, catchAsync(c.prepararEnvioDaCarteira))
  .post("/carteira/confirmar", eu, idempotencia, validar(s.carteira), catchAsync(c.enviarCarteira))
  .post("/turmas/:id/inscricao", eu, idempotencia, modulo("TURMAS_LIGADAS"), validar(porTurma), catchAsync(c.inscrever))
  .delete("/turmas/:id/inscricao", eu, idempotencia, validar(porTurma), catchAsync(c.desistir))
  .post("/:id/concluir", eu, idempotencia, modulo("CURSOS_LIGADOS"), feitoEm, validar(s.porCurso), catchAsync(c.concluir));
