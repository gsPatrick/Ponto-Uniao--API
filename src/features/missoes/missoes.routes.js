/** O que o autônomo faz em uma missão. */
import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { feitoEm } from "../../middlewares/feito-em.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./missoes.controller.js";
import * as s from "./missoes.schema.js";

const comRede = [autenticar("autonomo"), contaAtiva, autonomo, idempotencia];
/** Vale também a ação feita sem internet, com a hora em X-Feito-Em. */
const pelaFila = [...comRede, feitoEm];

export default Router()
  .post("/:id/reserva", comRede, validar(s.reservar), catchAsync(c.reservar))
  .delete("/:id/reserva", comRede, validar(s.porId), catchAsync(c.cancelar))
  .post("/:id/codigo", comRede, validar(s.conferir), catchAsync(c.conferirCodigo))
  .post("/:id/presenca", pelaFila, validar(s.porId), catchAsync(c.confirmar))
  .post("/:id/entrada", pelaFila, validar(s.entrada), catchAsync(c.entrar))
  .post("/:id/saida", pelaFila, validar(s.saida), catchAsync(c.sair))
  .post("/:id/posicao", autenticar("autonomo"), contaAtiva, autonomo, validar(s.onde), catchAsync(c.posicao))
  .post("/:id/horarios", pelaFila, validar(s.horarios), catchAsync(c.informar))
  .post("/:id/horarios/aceitar", pelaFila, validar(s.porId), catchAsync(c.aceitar))
  .post("/:id/horarios/revisao", pelaFila, validar(s.porId), catchAsync(c.revisar))
  .post("/:id/atraso", pelaFila, validar(s.atraso), catchAsync(c.atrasar))
  .post("/:id/negada", pelaFila, validar(s.negada), catchAsync(c.negar))
  .post("/:id/extra/resposta", pelaFila, validar(s.extra), catchAsync(c.extra))
  .post("/:id/avaliacao-loja", pelaFila, validar(s.avaliacao), catchAsync(c.avaliar));
