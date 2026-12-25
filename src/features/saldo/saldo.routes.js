import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./saldo.controller.js";
import * as s from "./saldo.schema.js";

const dinheiro = [autenticar("gestor"), contaAtiva, gestor, empresaAtiva, permite("dinheiro")];

export default Router()
  .get("/saldo", dinheiro, validar(s.ver), catchAsync(c.ver))
  .get("/saldo.csv", dinheiro, validar(s.csv), catchAsync(c.csv))
  .post("/saldo/recargas", dinheiro, idempotencia, validar(s.recarga), catchAsync(c.recarregar))
  .get("/estornos", dinheiro, validar(s.verEstornos), catchAsync(c.estornos))
  .get("/estornos.csv", dinheiro, validar(s.estornosCsv), catchAsync(c.estornosCsv));
