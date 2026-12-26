import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./empresa-encerrar.controller.js";
import * as s from "./empresa-encerrar.schema.js";

// Vale até com a empresa desativada: ela pode pedir, e fica esperando a equipe.
const dono = [autenticar("gestor"), contaAtiva, gestor, permite("conta")];
export default Router()
  .get("/encerramento", dono, catchAsync(c.ver))
  // Sem chave de repetição: a senha está no corpo. Pedir de novo responde 409.
  .post("/encerramento", dono, validar(s.pedir), catchAsync(c.pedir))
  .delete("/encerramento", dono, catchAsync(c.desistir));

const equipe = [autenticar("equipe"), contaAtiva];
export const equipeEncerrar = Router()
  .get("/:id/encerramento", equipe, validar(s.porId), catchAsync(c.equipeVer))
  .post("/:id/encerramento", equipe, idempotencia, validar(s.equipePedir), catchAsync(c.equipePedir))
  .delete("/:id/encerramento", equipe, validar(s.porId), catchAsync(c.equipeDesistir))
  .post("/:id/encerramento/concluir", equipe, idempotencia, validar(s.porId), catchAsync(c.equipeConcluir))
  .post("/:id/devolucao", equipe, idempotencia, validar(s.devolucao), catchAsync(c.devolucao));
