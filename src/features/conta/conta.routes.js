import { Router } from "express";
import { autenticar } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./conta.controller.js";
import * as s from "./conta.schema.js";

export default Router()
  .use(autenticar())
  .get("/preferencias", c.verPreferencias)
  .patch("/preferencias", validar(s.preferencias), catchAsync(c.salvarPreferencias))
  .post("/preferencias/restaurar", catchAsync(c.restaurarPreferencias))
  .get("/sessoes", catchAsync(c.sessoes))
  .delete("/sessoes", catchAsync(c.desligarOutras))
  .delete("/sessoes/:id", validar(s.porSessaoId), catchAsync(c.desligarSessao))
  .post("/duas-etapas", validar(s.comSenha), catchAsync(c.duasEtapas(true)))
  .delete("/duas-etapas", validar(s.comSenha), catchAsync(c.duasEtapas(false)))
  .post("/contato", validar(s.contato), catchAsync(c.pedirContato))
  .post("/contato/confirmar", validar(s.confirmarContato), catchAsync(c.confirmarContato));
