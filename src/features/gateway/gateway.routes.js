/** Em /v1/equipe, só para o dono. Sem Idempotency-Key: o corpo leva senha e segredo. */
import { Router } from "express";
import { soDono } from "../../middlewares/dono.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./gateway.controller.js";
import * as s from "./gateway.schema.js";

export default Router()
  .get("/gateway", soDono, catchAsync(c.ver))
  .get("/gateway/conferencia", soDono, catchAsync(c.conferencia))
  .get("/gateway/passagem", soDono, catchAsync(c.verPassagem))
  .post("/gateway/passagem", soDono, validar(s.passar), catchAsync(c.passar))
  .get("/gateway/comissoes", soDono, catchAsync(c.comissoes))
  .post("/gateway/comissoes", soDono, validar(s.soSenha), catchAsync(c.pedirComissao))
  .post("/gateway/pareceres", soDono, validar(s.parecer), catchAsync(c.parecer))
  .post("/gateway/credenciais/:id/avisos", soDono, validar(s.cadastrarAvisos), catchAsync(c.cadastrarAvisos))
  .post("/gateway/saida/tentar", soDono, catchAsync(c.tentarSaida))
  .post("/gateway/credenciais", soDono, validar(s.gravar), catchAsync(c.gravar))
  .post("/gateway/credenciais/:id/testar", soDono, validar(s.testar), catchAsync(c.testar))
  .post("/gateway/credenciais/:id/ativar", soDono, validar(s.ativar), catchAsync(c.ativar))
  .post("/gateway/credenciais/:id/desligar", soDono, validar(s.desligar), catchAsync(c.desligar))
  .put("/gateway/credenciais/:id/reserva", soDono, validar(s.mudarReserva), catchAsync(c.mudarReserva));
