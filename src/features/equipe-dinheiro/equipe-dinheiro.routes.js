import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./equipe-dinheiro.controller.js";
import * as s from "./equipe-dinheiro.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];
const grava = [...equipe, idempotencia];

export default Router()
  .get("/dinheiro/repasses", equipe, validar(s.repasses), catchAsync(c.repasses))
  .post("/dinheiro/repasses/:id/reenviar", grava, validar(s.porId), catchAsync(c.reenviar))
  .get("/dinheiro/faturas", equipe, validar(s.faturas), catchAsync(c.faturas))
  .put("/dinheiro/faturas/:id/nota-fiscal", grava, validar(s.notaFiscal), catchAsync(c.notaFiscal))
  .post("/dinheiro/empresas/:id/bloqueio", grava, validar(s.bloqueio), catchAsync(c.bloqueio))
  .get("/dinheiro/problemas", equipe, validar(s.problemas), catchAsync(c.problemas))
  .get("/dinheiro/ganhos", equipe, validar(s.ganhos), catchAsync(c.ganhos))
  .post("/dinheiro/ganhos/:id/reter", grava, validar(s.reter), catchAsync(c.reter))
  .get("/dinheiro/retidos", equipe, validar(s.retidos), catchAsync(c.retidos))
  .post("/dinheiro/retidos/:id/liberar", grava, validar(s.porId), catchAsync(c.liberar))
  .post("/dinheiro/retidos/:id/descontar", grava, validar(s.descontar), catchAsync(c.descontar))
  .get("/dinheiro/contestacoes", equipe, validar(s.contestacoes), catchAsync(c.contestacoes))
  .post("/dinheiro/contestacoes/:id/decisao", grava, validar(s.decidir), catchAsync(c.decidir));
