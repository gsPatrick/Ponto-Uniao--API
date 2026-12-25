import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./saldo.controller.js";
import * as s from "./saldo.schema.js";

// A empresa desativada ainda vê o que tem de saldo. Pôr mais, não.
const dinheiro = [autenticar("gestor"), contaAtiva, gestor, permite("dinheiro")];

export default Router()
  .get("/saldo", dinheiro, validar(s.ver), catchAsync(c.ver))
  .get("/saldo.csv", dinheiro, validar(s.csv), catchAsync(c.csv))
  .post("/saldo/recargas", dinheiro, empresaAtiva, idempotencia, validar(s.recarga), catchAsync(c.recarregar))
  .get("/saldo/recargas/:id", dinheiro, validar(s.porId), catchAsync(c.recarga))
  .delete("/saldo/recargas/:id", dinheiro, idempotencia, validar(s.porId), catchAsync(c.cancelarRecarga))
  // Quem já pagou pode dizer isso mesmo com a empresa desativada.
  .put("/saldo/recargas/:id/informada", dinheiro, idempotencia, validar(s.porId), catchAsync(c.informarRecarga))
  .delete("/saldo/recargas/:id/informada", dinheiro, idempotencia, validar(s.porId), catchAsync(c.naoPaguei))
  .post("/saldo/recargas/:id/comprovante", dinheiro, idempotencia, validar(s.porId), catchAsync(c.mandarComprovante))
  .get("/saldo/recargas/:id/comprovante", dinheiro, validar(s.porId), catchAsync(c.comprovante))
  .get("/estornos", dinheiro, validar(s.verEstornos), catchAsync(c.estornos))
  .get("/estornos.csv", dinheiro, validar(s.estornosCsv), catchAsync(c.estornosCsv));
