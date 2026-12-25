import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./cadastro.controller.js";
import * as s from "./cadastro.schema.js";

export default Router()
  .use(autenticar(), contaAtiva)
  .get("/", catchAsync(c.ver))
  .patch("/", validar(s.salvar), catchAsync(c.salvar))
  .post("/arquivos", validar(s.pedirEnvio), catchAsync(c.pedirEnvio))
  .post("/enviar", catchAsync(c.enviar))
  .post("/revisao", catchAsync(c.revisar(true)))
  .delete("/revisao", catchAsync(c.revisar(false)))
  .post("/entrar", catchAsync(c.entrar));
