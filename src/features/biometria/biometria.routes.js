import { Router } from "express";
import { autenticar } from "../../middlewares/autenticar.js";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./biometria.controller.js";
import * as s from "./biometria.schema.js";

const QUARTO = 900;
/** /v1/acesso/biometria: entrar sem senha. */
export const entradaRoutes = Router()
  .post("/opcoes", limite("chave-opcoes", 60, QUARTO), catchAsync(c.pedirEntrada))
  .post("/", limite("chave-entrar", 30, QUARTO), validar(s.entrar), catchAsync(c.entrar));

/** /v1/conta/biometria: ligar, ver, remover e confirmar. */
export default Router()
  .use(autenticar())
  .get("/", catchAsync(c.listar))
  .post("/opcoes", validar(s.pedirNova), catchAsync(c.pedirNova))
  .post("/", validar(s.guardarNova), catchAsync(c.guardarNova))
  .post("/confirmar/opcoes", catchAsync(c.pedirConfirmacao))
  .post("/confirmar", validar(s.confirmar), catchAsync(c.confirmar))
  .delete("/:id", validar(s.remover), catchAsync(c.remover));
